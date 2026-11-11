import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import type { StakeScope } from '../src/modules/auth/domain/auth.domain'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { AlmacenamientoArchivos } from '../src/modules/archivos/application/ports/almacenamiento-archivos'
import { DocumentoAsistenciaRepository, type CambiosDocumento, type DatosDocumento,
  type FiltroDocumentos } from '../src/modules/archivos/application/ports/documento-asistencia.repository'
import { MAX_DOCUMENTO_BYTES, type DocumentoGuardado } from '../src/modules/archivos/domain/documento-asistencia'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ACT_A = '33333333-3333-4333-8333-333333333333'
const ACT_B = '44444444-4444-4444-8444-444444444444'
const origin = 'http://localhost:4000'
const pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from('contenido sintético')])
const visible = (estacaId: string | null, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && (estacaId === null || estacaId === scope.stakeId))

class DocumentosEnMemoria extends DocumentoAsistenciaRepository {
  readonly datos: DocumentoGuardado[] = []
  private readonly estacas = new Map([[ACT_A, A], [ACT_B, B]])
  async listar(f: FiltroDocumentos, scope: StakeScope) {
    const items = this.datos.filter((d) => visible(d.estacaId, scope) && (!f.actividadId || d.actividadId === f.actividadId))
    return { items, total: items.length }
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((d) => d.id === id && visible(d.estacaId, scope)) ?? null
  }
  async estacaDeActividad(actividadId: string, scope: StakeScope) {
    const estacaId = this.estacas.get(actividadId)
    return estacaId !== undefined && visible(estacaId, scope) ? { estacaId } : null
  }
  async crear(d: DatosDocumento, _actorId: string) {
    const doc: DocumentoGuardado = { id: crypto.randomUUID(), actividadId: d.actividadId, actividadCodigo: 'ACT-1',
      actividadTitulo: 'Actividad sintética', fechaActividad: '2026-10-16', nombreArchivo: d.nombreArchivo,
      tipoArchivo: 'pdf', tamanoBytes: d.tamanoBytes, totalAsistentesReportados: d.totalAsistentesReportados,
      observaciones: d.observaciones, subidoPor: 'Actor', subidoEn: new Date(), clave: d.clave, mime: d.mime,
      estacaId: this.estacas.get(d.actividadId) ?? null }
    this.datos.push(doc)
    return doc
  }
  async actualizar(id: string, cambios: CambiosDocumento, scope: StakeScope) {
    const doc = await this.buscar(id, scope)
    if (!doc) return null
    Object.assign(doc, cambios)
    return doc
  }
  async eliminar(id: string, scope: StakeScope) {
    const doc = await this.buscar(id, scope)
    if (!doc) return false
    this.datos.splice(this.datos.indexOf(doc), 1)
    return true
  }
}

class ArchivosEnMemoria extends AlmacenamientoArchivos {
  readonly datos = new Map<string, Buffer>()
  async guardar(datos: Buffer, extension: string) {
    const clave = `${crypto.randomUUID()}.${extension}`
    this.datos.set(clave, datos)
    return clave
  }
  async leer(clave: string) { return this.datos.get(clave) ?? null }
  async borrar(clave: string) { this.datos.delete(clave) }
}

const multipart = (datos: Buffer, nombre = 'Hoja de firmas.pdf') => Buffer.concat([
  Buffer.from(`--prueba\r\nContent-Disposition: form-data; name="documento"; filename="${nombre}"\r\nContent-Type: application/pdf\r\n\r\n`),
  datos, Buffer.from('\r\n--prueba--\r\n')
])

describe('documentos de asistencia (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const documentos = new DocumentosEnMemoria()
  const archivos = new ArchivosEnMemoria()
  const audit = new InMemoryAuditRepository()
  const cookies: Record<string, string> = {}

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(new BcryptPasswordHasher(4))
      .overrideProvider(DocumentoAsistenciaRepository).useValue(documentos)
      .overrideProvider(AlmacenamientoArchivos).useValue(archivos)
      .overrideProvider(AuditLogRepository).useValue(audit)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [['admin', null], ['coordinador', A], ['lectura', A], ['voluntario', A]] as const) {
      const user = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role: rol, passwordHash: await new BcryptPasswordHasher(4).hash('clave-sintetica-segura'),
        mustChangePassword: false })
      user.stakeId = estacaId
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', headers: { origin },
        payload: { email: user.email, password: 'clave-sintetica-segura' } })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })
  afterEach(() => { documentos.datos.length = 0; archivos.datos.clear(); audit.items.length = 0 })

  const subir = (actividad: string, rol?: string, datos: Buffer = pdf, nombre?: string, total = 105) =>
    app.inject({ method: 'POST', url: `/api/v1/documentos-asistencia?actividadId=${actividad}&totalAsistentes=${total}`,
      headers: { origin, ...(rol ? { cookie: cookies[rol] } : {}), 'content-type': 'multipart/form-data; boundary=prueba' },
      payload: multipart(datos, nombre) })
  const pedir = (method: 'GET' | 'DELETE' | 'PATCH', url: string, rol?: string, payload?: object) =>
    app.inject({ method, url: `/api/v1/documentos-asistencia${url}`, headers: { origin, ...(rol ? { cookie: cookies[rol] } : {}) }, payload })

  it('exige sesión, rol permitido y alcance por Estaca', async () => {
    expect((await subir(ACT_A)).statusCode).toBe(401)
    expect((await pedir('GET', '')).statusCode).toBe(401)
    for (const rol of ['lectura', 'voluntario']) {
      expect((await subir(ACT_A, rol)).statusCode).toBe(403)
      expect((await pedir('GET', '', rol)).statusCode).toBe(403)
    }
    expect((await subir(ACT_B, 'coordinador')).statusCode).toBe(404)
  })

  it('sube un PDF por su contenido, saneando el nombre, y deja auditoría', async () => {
    const res = await subir(ACT_A, 'coordinador', pdf, '..\\..\\ruta/Hoja;firmas.pdf')
    expect(res.statusCode).toBe(201)
    expect(res.json()).toMatchObject({ nombreArchivo: 'Hojafirmas.pdf', tipoArchivo: 'pdf',
      totalAsistentesReportados: 105, tamanoBytes: pdf.length })
    const [clave] = [...archivos.datos.keys()]
    expect(clave).toMatch(/\.pdf$/)
    expect(audit.items.map((e) => e.action)).toContain('asistencia.documento.subido')
  })

  it('rechaza contenido que no es PDF, Excel ni imagen aunque declare serlo, y el exceso de tamaño', async () => {
    expect((await subir(ACT_A, 'admin', Buffer.from('MZ ejecutable'), 'falso.pdf')).statusCode).toBe(400)
    expect((await subir(ACT_A, 'admin', Buffer.concat([pdf, Buffer.alloc(MAX_DOCUMENTO_BYTES)]))).statusCode).toBe(400)
    expect(archivos.datos.size).toBe(0)
  })

  it('descarga como adjunto con tipo fijo y sin sniffing, y audita la lectura', async () => {
    const id = (await subir(ACT_A, 'coordinador')).json().id as string
    const res = await pedir('GET', `/${id}/archivo`, 'coordinador')
    expect(res.statusCode).toBe(200)
    expect(res.rawPayload).toEqual(pdf)
    expect(res.headers['content-type']).toContain('application/pdf')
    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(String(res.headers['content-disposition'])).toContain('attachment')
    expect(audit.items.map((e) => e.action)).toContain('asistencia.documento.leido')
    expect((await pedir('GET', `/${id}/archivo`, 'lectura')).statusCode).toBe(403)
  })

  it('lista por actividad y elimina el archivo físico junto con el registro', async () => {
    const id = (await subir(ACT_A, 'admin')).json().id as string
    const lista = (await pedir('GET', `?actividadId=${ACT_A}`, 'coordinador')).json()
    expect(lista.total).toBe(1)
    expect((await pedir('DELETE', `/${id}`, 'coordinador')).statusCode).toBe(204)
    expect(archivos.datos.size).toBe(0)
    expect((await pedir('DELETE', `/${id}`, 'coordinador')).statusCode).toBe(404)
  })

  it('edita total y observaciones con permiso y alcance, y deja auditoría', async () => {
    const id = (await subir(ACT_A, 'coordinador')).json().id as string
    expect((await pedir('PATCH', `/${id}`, undefined, { totalAsistentesReportados: 90 })).statusCode).toBe(401)
    expect((await pedir('PATCH', `/${id}`, 'lectura', { totalAsistentesReportados: 90 })).statusCode).toBe(403)
    expect((await pedir('PATCH', `/${id}`, 'coordinador', {})).statusCode).toBe(400)
    const res = await pedir('PATCH', `/${id}`, 'coordinador', { totalAsistentesReportados: 90, observaciones: 'Corregido' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ totalAsistentesReportados: 90, observaciones: 'Corregido' })
    expect(audit.items.map((e) => e.action)).toContain('asistencia.documento.editado')
    expect((await pedir('PATCH', `/${crypto.randomUUID()}`, 'coordinador', { totalAsistentesReportados: 1 })).statusCode).toBe(404)
  })
})
