import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { AlmacenamientoArchivos } from '../src/modules/archivos/application/ports/almacenamiento-archivos'
import { FotosPersonaRepository } from '../src/modules/archivos/application/ports/fotos-persona.repository'
import { tipoDeClave } from '../src/modules/archivos/domain/foto'
import { AlmacenamientoLocal } from '../src/modules/archivos/infrastructure/almacenamiento-local'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const PA = '33333333-3333-4333-8333-333333333333'
const PB = '44444444-4444-4444-8444-444444444444'
const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const jpeg = Buffer.from([255, 216, 255, 1, 2, 3])
const origin = 'http://localhost:4000'

class FotosEnMemoria extends FotosPersonaRepository {
  readonly claves = new Map([[PA, null as string | null], [PB, null as string | null]])
  async buscar(id: string, scope: { kind: string; stakeId?: string }) {
    const estacaId = id === PA ? A : id === PB ? B : null
    if (!estacaId || scope.kind === 'none' || (scope.kind === 'stake' && scope.stakeId !== estacaId)) return null
    return { estacaId, clave: this.claves.get(id) ?? null }
  }
  async personaDeUsuario() { return PA }
  async cambiar(id: string, scope: { kind: string; stakeId?: string }, anterior: string | null, nueva: string | null) {
    if (!await this.buscar(id, scope) || this.claves.get(id) !== anterior) return false
    this.claves.set(id, nueva)
    return true
  }
}

class ArchivosEnMemoria extends AlmacenamientoArchivos {
  readonly datos = new Map<string, Buffer>()
  async guardar(datos: Buffer, tipo: 'image/jpeg' | 'image/png' | 'image/webp') {
    const clave = `${crypto.randomUUID()}.${tipo === 'image/png' ? 'png' : tipo === 'image/jpeg' ? 'jpg' : 'webp'}`
    this.datos.set(clave, datos)
    return clave
  }
  async leer(clave: string) { return this.datos.get(clave) ?? null }
  async borrar(clave: string) { this.datos.delete(clave) }
}

const multipart = (datos: Buffer) => Buffer.concat([
  Buffer.from('--prueba\r\nContent-Disposition: form-data; name="foto"; filename="../../secreto.jpg"\r\nContent-Type: image/jpeg\r\n\r\n'),
  datos, Buffer.from('\r\n--prueba--\r\n')
])

describe('fotos de personas (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const personas = new FotosEnMemoria()
  const archivos = new ArchivosEnMemoria()
  const audit = new InMemoryAuditRepository()
  const cookies: Record<string, string> = {}

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(new BcryptPasswordHasher(4))
      .overrideProvider(FotosPersonaRepository).useValue(personas)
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

  const pedir = (method: 'GET' | 'POST' | 'DELETE', id: string, rol?: string, datos?: Buffer) =>
    app.inject({ method, url: `/api/v1/personas/${id}/foto`, headers: { origin,
      ...(rol ? { cookie: cookies[rol] } : {}),
      ...(datos ? { 'content-type': 'multipart/form-data; boundary=prueba' } : {}) },
    ...(datos ? { payload: multipart(datos) } : {}) })

  it('exige sesión, rol y alcance por Estaca en las tres operaciones', async () => {
    for (const metodo of ['GET', 'POST', 'DELETE'] as const) {
      expect((await pedir(metodo, PA)).statusCode).toBe(401)
      expect((await pedir(metodo, PA, 'lectura', metodo === 'POST' ? png : undefined)).statusCode).toBe(403)
      expect((await pedir(metodo, PB, 'coordinador', metodo === 'POST' ? png : undefined)).statusCode).toBe(404)
    }
    expect((await pedir('POST', PA, 'voluntario', png)).statusCode).toBe(403)
  })

  it('sube, lee y reemplaza sin conservar el archivo anterior', async () => {
    expect((await pedir('POST', PA, 'coordinador', png)).statusCode).toBe(200)
    const primera = personas.claves.get(PA)!
    expect(tipoDeClave(primera)).toBe('image/png')
    expect(archivos.datos.get(primera)).toEqual(png)
    const lectura = await pedir('GET', PA, 'voluntario')
    expect(lectura.statusCode).toBe(200)
    expect(lectura.rawPayload).toEqual(png)
    expect(lectura.headers['content-type']).toContain('image/png')
    expect(lectura.headers['x-content-type-options']).toBe('nosniff')
    expect(lectura.headers['cache-control']).toContain('private')
    expect((await pedir('POST', PA, 'admin', jpeg)).statusCode).toBe(200)
    expect(archivos.datos.has(primera)).toBe(false)
    expect(personas.claves.get(PA)).not.toBe(primera)
    expect(audit.items.map((e) => e.action)).toContain('persona.foto.subida')
    expect(JSON.stringify(audit.items)).not.toContain('secreto.jpg')
  })

  it('rechaza contenido incorrecto, exceso de tamaño y clave de ruta maliciosa', async () => {
    expect((await pedir('POST', PA, 'admin', Buffer.from('texto'))).statusCode).toBe(400)
    expect((await pedir('POST', PA, 'admin', Buffer.alloc(2 * 1024 * 1024 + 1))).statusCode).toBe(400)
    expect((await pedir('GET', '../otra', 'admin')).statusCode).not.toBe(200)
    const local = new AlmacenamientoLocal({ ARCHIVOS_DIR: '.local/prueba-fotos' } as never)
    await expect(local.leer('../fuera.jpg')).rejects.toThrow('Clave de foto inválida')
    await expect(local.borrar('..\\fuera.jpg')).rejects.toThrow('Clave de foto inválida')
  })

  it('falla cerrado si la auditoría no puede persistir y elimina foto autorizada', async () => {
    const previa = personas.claves.get(PA)!
    audit.fallar = true
    try {
      expect((await pedir('POST', PA, 'admin', png)).statusCode).toBe(500)
      expect(personas.claves.get(PA)).toBe(previa)
      expect((await pedir('DELETE', PA, 'admin')).statusCode).toBe(500)
      expect(personas.claves.get(PA)).toBe(previa)
    } finally { audit.fallar = false }
    expect((await pedir('DELETE', PA, 'coordinador')).statusCode).toBe(204)
    expect(archivos.datos.has(previa)).toBe(false)
    expect((await pedir('GET', PA, 'admin')).statusCode).toBe(404)
    expect(audit.items.map((e) => e.action)).toContain('persona.foto.eliminada')
  })
})
