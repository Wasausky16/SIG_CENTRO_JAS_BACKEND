import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { StakeScope, UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { AsistenciaRepository } from '../src/modules/asistencia/application/ports/asistencia.repository'
import { PersonaInvalida, PersonaNoParticipante, type AsistenciaGuardada, type RegistroAsistencia,
  type ReporteAsistencia, type TipoListado } from '../src/modules/asistencia/domain/asistencia'
import { InMemoryAuditRepository } from './support/in-memory-audit'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ACTIVIDAD_A = '33333333-3333-4333-8333-333333333333'
const ACTIVIDAD_B = '44444444-4444-4444-8444-444444444444'
const PERSONA_A = '55555555-5555-4555-8555-555555555555'
const PERSONA_B = '66666666-6666-4666-8666-666666666666'
const BARRIO_A = '77777777-7777-4777-8777-777777777777'
const FECHA = '2026-10-10'
const CLAVE = 'clave-sintetica-segura-1'
const ORIGEN = 'http://localhost:4000'

class AsistenciaEnMemoria extends AsistenciaRepository {
  sesiones = new Map<string, AsistenciaGuardada[]>()
  instantaneas: ReporteAsistencia[] = []
  usuarios = new Map<string, string>()
  noParticipantes = new Set<string>()
  private estaca(id: string) { return id === ACTIVIDAD_A ? A : id === ACTIVIDAD_B ? B : null }
  private visible(estacaId: string, scope: StakeScope) {
    return scope.kind === 'all' || (scope.kind === 'stake' && scope.stakeId === estacaId)
  }
  async actividad(id: string, scope: StakeScope) {
    const estacaId = this.estaca(id)
    return estacaId && this.visible(estacaId, scope) ? { estacaId } : null
  }
  async personaVisible(id: string, scope: StakeScope) {
    const estacaId = id === PERSONA_A ? A : id === PERSONA_B ? B : null
    return Boolean(estacaId && this.visible(estacaId, scope))
  }
  async personaDeUsuario(id: string) { return this.usuarios.get(id) ?? null }
  async reemplazar(id: string, fecha: string, registros: RegistroAsistencia[], _actor: string,
    scope: StakeScope) {
    if (!await this.actividad(id, scope)) return false
    if (!(await Promise.all(registros.map((r) => this.personaVisible(r.personaId, scope))))
      .every(Boolean)) throw new PersonaInvalida()
    if (registros.some((r) => this.noParticipantes.has(r.personaId))) throw new PersonaNoParticipante()
    this.sesiones.set(`${id}:${fecha}`, registros.map((r) => ({ ...r,
      barrioId: r.personaId === PERSONA_A ? BARRIO_A : null })))
    return true
  }
  async sesion(id: string, fecha: string, scope: StakeScope) {
    return await this.actividad(id, scope) ? this.sesiones.get(`${id}:${fecha}`) ?? [] : []
  }
  async generarReporte(id: string, fecha: string, notas: string | null, _actor: string,
    scope: StakeScope) {
    if (!await this.actividad(id, scope)) return null
    const registros = await this.sesion(id, fecha, scope)
    const presentes = registros.filter((r) => r.estado === 'Presente' || r.estado === 'Tarde').length
    const porcentaje = registros.length ? (100 * presentes / registros.length).toFixed(2) : '0.00'
    const porBarrio = [...new Set(registros.map((r) => r.barrioId))].map((barrioId) => {
      const barrio = registros.filter((r) => r.barrioId === barrioId)
      const presentesBarrio = barrio.filter((r) => r.estado === 'Presente' || r.estado === 'Tarde').length
      return { barrioId, esperados: barrio.length, presentes: presentesBarrio,
        porcentaje: (100 * presentesBarrio / barrio.length).toFixed(2) }
    })
    const reporte = { id: crypto.randomUUID(), actividadId: id, fecha,
      esperados: registros.length, presentes, confirmados: registros.filter((r) => r.confirmado).length,
      porcentaje, porBarrio, notas, generadoEn: new Date() }
    this.instantaneas.push(reporte)
    return reporte
  }
  async listado(id: string, fecha: string, tipo: TipoListado, scope: StakeScope) {
    const registros = await this.sesion(id, fecha, scope)
    const asistio = (r: AsistenciaGuardada) => r.estado === 'Presente' || r.estado === 'Tarde'
    const elegidos = registros.filter((r) => tipo === 'confirmados' ? r.confirmado : asistio(r))
    return { actividadId: id, fecha, tipo, confirmaron: registros.filter((r) => r.confirmado).length,
      asistenciaReal: registros.filter(asistio).length, enEsteReporte: elegidos.length,
      filas: elegidos.map((r) => ({ nombre: `Persona ${r.personaId.slice(0, 4)}`, celular: '900000001',
        fechaNacimiento: '2000-01-01', miembro: true, edad: 26, estaca: 'Estaca sintética', barrio: null })) }
  }
  async reportes(filtro: { actividadId?: string; page: number; limit: number }, scope: StakeScope) {
    const items = this.instantaneas.filter((r) => this.visible(this.estaca(r.actividadId)!, scope) &&
      (!filtro.actividadId || r.actividadId === filtro.actividadId))
    return { items: items.slice((filtro.page - 1) * filtro.limit, filtro.page * filtro.limit), total: items.length }
  }
  async historial(id: string, scope: StakeScope) {
    const items = [...this.sesiones.entries()].flatMap(([clave, registros]) => {
      const [actividadId, fecha] = clave.split(':')
      return this.visible(this.estaca(actividadId)!, scope) ? registros.filter((r) => r.personaId === id)
        .map((r) => ({ actividadId, fecha, estado: r.estado, barrioId: r.barrioId })) : []
    })
    return { items, total: items.length,
      presentes: items.filter((r) => r.estado === 'Presente' || r.estado === 'Tarde').length }
  }
}

describe('asistencia (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const asistencia = new AsistenciaEnMemoria()
  const cookies: Record<string, string> = {}
  const pedir = (method: 'GET' | 'POST' | 'PUT', url: string, cookie?: string,
    payload?: object) => app.inject({ method, url,
    headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload })
  const sesionA = `/api/v1/actividades/${ACTIVIDAD_A}/sesiones/${FECHA}/asistencia`
  const sesionB = `/api/v1/actividades/${ACTIVIDAD_B}/sesiones/${FECHA}/asistencia`

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(new BcryptPasswordHasher(4))
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .overrideProvider(AsistenciaRepository).useValue(asistencia)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [
      ['admin', null], ['coordinador', A], ['lectura', A], ['voluntario', A], ['sinestaca', null]
    ] as const) {
      const role: UserRole = rol === 'sinestaca' ? 'lectura' : rol
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role, passwordHash: await new BcryptPasswordHasher(4).hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = estacaId
      if (rol === 'voluntario') asistencia.usuarios.set(usuario.id, PERSONA_A)
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: usuario.email, password: CLAVE })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('exige sesión y roles adecuados', async () => {
    const rutas = [
      ['PUT', sesionA], ['GET', sesionA], ['GET', `${sesionA.replace('/asistencia', '/listado')}?tipo=asistencia`],
      ['POST', `/api/v1/actividades/${ACTIVIDAD_A}/sesiones/${FECHA}/reporte`],
      ['GET', '/api/v1/reportes-asistencia'], ['GET', `/api/v1/personas/${PERSONA_A}/asistencia`]
    ] as const
    for (const [metodo, ruta] of rutas) expect((await pedir(metodo, ruta)).statusCode).toBe(401)
    expect((await pedir('PUT', sesionA, cookies.lectura, [])).statusCode).toBe(403)
    expect((await pedir('POST', `/api/v1/actividades/${ACTIVIDAD_A}/sesiones/${FECHA}/reporte`,
      cookies.lectura, {})).statusCode).toBe(403)
    expect((await pedir('GET', sesionA, cookies.voluntario)).statusCode).toBe(403)
    expect((await pedir('GET', `${sesionA.replace('/asistencia', '/listado')}?tipo=asistencia`, cookies.lectura)).statusCode).toBe(403)
    expect((await pedir('GET', sesionA, cookies.lectura)).statusCode).toBe(200)
  })

  it('reemplaza de forma idempotente y conserva instantáneas agregadas', async () => {
    const datos = [{ personaId: PERSONA_A, estado: 'Tarde', confirmado: true, notas: null }]
    expect((await pedir('PUT', sesionA, cookies.coordinador, datos)).statusCode).toBe(200)
    expect((await pedir('PUT', sesionA, cookies.coordinador, datos)).statusCode).toBe(200)
    expect((await pedir('GET', sesionA, cookies.coordinador)).json().registros).toHaveLength(1)
    const reporte = await pedir('POST', `/api/v1/actividades/${ACTIVIDAD_A}/sesiones/${FECHA}/reporte`,
      cookies.coordinador, {})
    expect(reporte.statusCode).toBe(201)
    expect(reporte.json()).toMatchObject({ esperados: 1, presentes: 1, confirmados: 1, porcentaje: '100.00',
      porBarrio: [{ barrioId: BARRIO_A, esperados: 1, presentes: 1, porcentaje: '100.00' }] })
    expect(JSON.stringify(reporte.json())).not.toMatch(/nombre|dni/i)
    expect((await pedir('PUT', sesionA, cookies.coordinador, [])).statusCode).toBe(200)
    expect((await pedir('GET', sesionA, cookies.coordinador)).json().registros).toHaveLength(0)
    expect((await pedir('GET', '/api/v1/reportes-asistencia', cookies.coordinador)).json().items[0])
      .toMatchObject({ esperados: 1, presentes: 1 })
  })

  it('solo registra asistencia de participantes y distingue confirmados de asistencia real', async () => {
    asistencia.noParticipantes.add(PERSONA_A)
    const rechazo = await pedir('PUT', sesionA, cookies.coordinador, [{ personaId: PERSONA_A, estado: 'Presente' }])
    expect(rechazo.statusCode).toBe(400)
    expect(rechazo.json().message).toContain('participantes')
    asistencia.noParticipantes.delete(PERSONA_A)
    const registros = [{ personaId: PERSONA_A, estado: 'Presente', confirmado: true },
      { personaId: PERSONA_B, estado: 'Ausente' }]
    // PERSONA_B es de la Estaca B: el coordinador de A no puede registrarla.
    expect((await pedir('PUT', sesionA, cookies.coordinador, registros)).statusCode).toBe(400)
    const guardado = await pedir('PUT', sesionA, cookies.coordinador, [registros[0]])
    expect(guardado.json().registros).toEqual([expect.objectContaining({ personaId: PERSONA_A, confirmado: true })])
    const ruta = sesionA.replace('/asistencia', '/listado')
    const confirmados = await pedir('GET', `${ruta}?tipo=confirmados`, cookies.coordinador)
    expect(confirmados.statusCode).toBe(200)
    expect(confirmados.json()).toMatchObject({ tipo: 'confirmados', confirmaron: 1, asistenciaReal: 1, enEsteReporte: 1 })
    expect(Object.keys(confirmados.json().filas[0]).sort()).toEqual(
      ['barrio', 'celular', 'edad', 'estaca', 'fechaNacimiento', 'miembro', 'nombre'])
    expect((await pedir('GET', `${ruta}?tipo=otro`, cookies.coordinador)).statusCode).toBe(400)
    expect((await pedir('GET', `${ruta}`, cookies.coordinador)).statusCode).toBe(400)
    expect((await pedir('GET', `${sesionB.replace('/asistencia', '/listado')}?tipo=asistencia`, cookies.coordinador)).statusCode).toBe(404)
  })

  it('impide leer y escribir la Estaca B y falla cerrado sin Estaca', async () => {
    expect((await pedir('GET', sesionB, cookies.coordinador)).statusCode).toBe(404)
    expect((await pedir('PUT', sesionB, cookies.coordinador, [])).statusCode).toBe(404)
    expect((await pedir('PUT', sesionA, cookies.coordinador,
      [{ personaId: PERSONA_B, estado: 'Presente' }])).statusCode).toBe(400)
    expect((await pedir('GET', `/api/v1/personas/${PERSONA_B}/asistencia`, cookies.coordinador))
      .statusCode).toBe(404)
    expect((await pedir('GET', '/api/v1/reportes-asistencia', cookies.sinestaca)).json().total).toBe(0)
    expect((await pedir('GET', `/api/v1/personas/${PERSONA_B}/asistencia`, cookies.voluntario))
      .statusCode).toBe(404)
    expect((await pedir('GET', `/api/v1/personas/${PERSONA_A}/asistencia`, cookies.voluntario))
      .statusCode).toBe(200)
  })
})
