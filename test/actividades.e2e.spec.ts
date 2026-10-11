import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { StakeScope, UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { ActividadRepository, PersonasVisibles, type DatosActividad,
  type FiltroActividades } from '../src/modules/actividades/application/ports/actividad.repository'
import type { Actividad, Asignacion, ElementoChecklist, EstadoActividad } from '../src/modules/actividades/domain/actividad'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const PERSONA_A = '33333333-3333-4333-8333-333333333333'
const PERSONA_B = '44444444-4444-4444-8444-444444444444'
const ORIGEN = 'http://localhost:4000'
const CLAVE = 'clave-sintetica-segura-1'
const visible = (a: Actividad, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && (a.estacaId === null || a.estacaId === scope.stakeId))
const editable = (a: Actividad, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && a.estacaId === scope.stakeId)

class ActividadesEnMemoria extends ActividadRepository {
  datos: Actividad[] = []
  asignadas = new Map<string, Asignacion[]>()
  listas = new Map<string, ElementoChecklist[]>()
  private secuencia = 0

  async listar(f: FiltroActividades, scope: StakeScope) {
    const items = this.datos.filter((a) => visible(a, scope) &&
      (!f.estacaId || a.estacaId === f.estacaId) && (!f.estado || a.estado === f.estado) &&
      (!f.desde || Boolean(a.inicio && a.inicio >= f.desde)) &&
      (!f.hasta || Boolean(a.inicio && a.inicio <= f.hasta)))
    return { items: items.slice((f.page - 1) * f.limit, f.page * f.limit), total: items.length }
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((a) => a.id === id && visible(a, scope)) ?? null
  }
  async crear(d: DatosActividad, _actorId: string) {
    const ahora = new Date()
    const a: Actividad = {
      id: crypto.randomUUID(), codigo: `ACT-${ahora.getUTCFullYear()}-${String(++this.secuencia).padStart(3, '0')}`,
      titulo: d.titulo, descripcion: d.descripcion ?? null, tipoId: d.tipoId ?? null,
      estacaId: d.estacaId ?? null, inicio: d.inicio ?? null, fin: d.fin ?? null,
      lugar: d.lugar ?? null, estado: 'Planificada', coordinadorUsuarioId: d.coordinadorUsuarioId ?? null,
      presupuestoEstimado: d.presupuestoEstimado ?? null, beneficiariosObjetivo: d.beneficiariosObjetivo ?? null,
      objetivos: d.objetivos ?? null, creadoEn: ahora, actualizadoEn: ahora, gastado: '0.00'
    }
    this.datos.push(a)
    return a
  }
  async editar(id: string, d: Partial<DatosActividad>, scope: StakeScope) {
    const a = this.datos.find((v) => v.id === id && editable(v, scope))
    if (!a) return null
    Object.assign(a, {
      ...(d.titulo !== undefined && { titulo: d.titulo }),
      ...(d.estacaId !== undefined && { estacaId: d.estacaId }),
      ...(d.inicio !== undefined && { inicio: d.inicio }),
      ...(d.fin !== undefined && { fin: d.fin }),
      ...(d.presupuestoEstimado !== undefined && { presupuestoEstimado: d.presupuestoEstimado })
    })
    return a
  }
  async cambiarEstado(id: string, actual: EstadoActividad, siguiente: EstadoActividad, scope: StakeScope) {
    const a = this.datos.find((v) => v.id === id && editable(v, scope) && v.estado === actual)
    if (!a) return null
    a.estado = siguiente
    return a
  }
  async eliminar(id: string, scope: StakeScope) {
    const indice = this.datos.findIndex((a) => a.id === id && editable(a, scope) && a.estado === 'Planificada')
    if (indice < 0) return false
    this.datos.splice(indice, 1)
    return true
  }
  async asignaciones(id: string) { return this.asignadas.get(id) ?? [] }
  async reemplazarAsignaciones(id: string, datos: Asignacion[], scope: StakeScope) {
    if (!this.datos.some((a) => a.id === id && editable(a, scope))) return false
    this.asignadas.set(id, datos)
    return true
  }
  async checklist(id: string) { return this.listas.get(id) ?? [] }
  async reemplazarChecklist(id: string, datos: Omit<ElementoChecklist, 'id'>[], scope: StakeScope) {
    if (!this.datos.some((a) => a.id === id && editable(a, scope))) return false
    this.listas.set(id, datos.map((d) => ({ ...d, id: crypto.randomUUID() })))
    return true
  }
  async tipoValido(_id: string) { return true }
  async estacaValida(id: string) { return id === A || id === B }
}

class PersonasDePrueba extends PersonasVisibles {
  async existen(ids: string[], scope: StakeScope) {
    return ids.every((id) => (id === PERSONA_A && (scope.kind === 'all' ||
      (scope.kind === 'stake' && scope.stakeId === A))) ||
      (id === PERSONA_B && (scope.kind === 'all' ||
        (scope.kind === 'stake' && scope.stakeId === B))))
  }
}

describe('actividades (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const actividades = new ActividadesEnMemoria()
  const cookies: Record<string, string> = {}
  const pedir = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string,
    cookie?: string, payload?: object) => app.inject({
    method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload
  })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(ActividadRepository).useValue(actividades)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .overrideProvider(PersonasVisibles).useValue(new PersonasDePrueba())
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [
      ['admin', null], ['coordinador', A], ['voluntario', A], ['lectura', A], ['sinestaca', null]
    ] as const) {
      const role: UserRole = rol === 'sinestaca' ? 'lectura' : rol
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role, passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = estacaId
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: usuario.email, password: CLAVE })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('exige sesión en todas las rutas y rol editor en escrituras', async () => {
    const id = crypto.randomUUID()
    const rutas = [
      ['GET', '/api/v1/actividades'], ['GET', `/api/v1/actividades/${id}`],
      ['POST', '/api/v1/actividades'], ['PATCH', `/api/v1/actividades/${id}`],
      ['DELETE', `/api/v1/actividades/${id}`], ['PUT', `/api/v1/actividades/${id}/asignaciones`],
      ['PUT', `/api/v1/actividades/${id}/checklist`], ['POST', `/api/v1/actividades/${id}/estado`]
    ] as const
    for (const [metodo, ruta] of rutas) {
      expect((await pedir(metodo, ruta)).statusCode).toBe(401)
      if (metodo !== 'GET') expect((await pedir(metodo, ruta, cookies.lectura)).statusCode).toBe(403)
    }
    expect((await pedir('GET', '/api/v1/actividades', cookies.lectura)).statusCode).toBe(200)
  })

  it('filtra Estacas, permite leer Centro y protege escrituras', async () => {
    const centro = await pedir('POST', '/api/v1/actividades', cookies.admin,
      { titulo: 'Actividad del Centro', presupuestoEstimado: '100.00' })
    const propia = await pedir('POST', '/api/v1/actividades', cookies.coordinador,
      { titulo: 'Actividad A', estacaId: A })
    const ajena = await pedir('POST', '/api/v1/actividades', cookies.admin,
      { titulo: 'Actividad B', estacaId: B })
    expect(centro.statusCode).toBe(201)
    expect(propia.statusCode).toBe(201)
    expect(ajena.statusCode).toBe(201)
    expect(propia.json().codigo).toMatch(/^ACT-\d{4}-\d{3}$/)
    expect(new Set([centro.json().codigo, propia.json().codigo, ajena.json().codigo]).size).toBe(3)
    const lista = await pedir('GET', '/api/v1/actividades', cookies.coordinador)
    expect(lista.json().total).toBe(2)
    expect((await pedir('GET', `/api/v1/actividades/${centro.json().id}`, cookies.coordinador)).statusCode).toBe(200)
    expect((await pedir('GET', `/api/v1/actividades/${ajena.json().id}`, cookies.coordinador)).statusCode).toBe(404)
    expect((await pedir('PATCH', `/api/v1/actividades/${ajena.json().id}`, cookies.coordinador,
      { titulo: 'Intento' })).statusCode).toBe(404)
    expect((await pedir('PATCH', `/api/v1/actividades/${centro.json().id}`, cookies.coordinador,
      { titulo: 'Intento' })).statusCode).toBe(403)
    expect((await pedir('POST', '/api/v1/actividades', cookies.coordinador,
      { titulo: 'Sin Estaca' })).statusCode).toBe(403)
    expect((await pedir('POST', '/api/v1/actividades', cookies.coordinador,
      { titulo: 'Estaca B', estacaId: B })).statusCode).toBe(403)
    expect((await pedir('GET', '/api/v1/actividades', cookies.sinestaca)).json().total).toBe(0)
    actividades.datos.find((a) => a.id === centro.json().id)!.gastado = '25.35'
    expect((await pedir('GET', `/api/v1/actividades/${centro.json().id}`, cookies.admin)).json().presupuesto)
      .toEqual({ estimado: '100.00', gastado: '25.35', saldo: '74.65' })
  })

  it('valida fechas, asignaciones, checklist y estados', async () => {
    expect((await pedir('POST', '/api/v1/actividades', cookies.admin,
      { titulo: 'Fechas', inicio: '2026-12-02', fin: '2026-12-01' })).statusCode).toBe(400)
    const creada = await pedir('POST', '/api/v1/actividades', cookies.coordinador,
      { titulo: 'Jornada', estacaId: A, inicio: '2026-12-01', fin: '2026-12-02' })
    const id = creada.json().id
    expect((await pedir('PATCH', `/api/v1/actividades/${id}`, cookies.coordinador,
      { titulo: 'Jornada editada' })).statusCode).toBe(200)
    expect((await pedir('PATCH', `/api/v1/actividades/${id}`, cookies.coordinador,
      { fin: '2026-11-30' })).statusCode).toBe(400)
    expect((await pedir('PUT', `/api/v1/actividades/${id}/asignaciones`, cookies.coordinador,
      [{ personaId: PERSONA_B }])).statusCode).toBe(400)
    expect((await pedir('PUT', `/api/v1/actividades/${id}/asignaciones`, cookies.coordinador,
      [{ personaId: PERSONA_A, rol: 'Apoyo' }])).json().asignaciones)
      .toEqual([{ personaId: PERSONA_A, rol: 'Apoyo' }])
    expect((await pedir('PUT', `/api/v1/actividades/${id}/checklist`, cookies.coordinador,
      [{ etiqueta: 'Preparar local', completado: false, posicion: 0 }])).json().checklist).toHaveLength(1)
    expect((await pedir('POST', `/api/v1/actividades/${id}/estado`, cookies.coordinador,
      { estado: 'Finalizada' })).statusCode).toBe(409)
    expect((await pedir('POST', `/api/v1/actividades/${id}/estado`, cookies.coordinador,
      { estado: 'En Curso' })).statusCode).toBe(200)
    expect((await pedir('DELETE', `/api/v1/actividades/${id}`, cookies.coordinador)).statusCode).toBe(409)
    expect((await pedir('POST', `/api/v1/actividades/${id}/estado`, cookies.coordinador,
      { estado: 'Finalizada' })).statusCode).toBe(200)
    expect((await pedir('POST', `/api/v1/actividades/${id}/estado`, cookies.coordinador,
      { estado: 'Cancelada' })).statusCode).toBe(200)
    expect((await pedir('POST', `/api/v1/actividades/${id}/estado`, cookies.coordinador,
      { estado: 'En Curso' })).statusCode).toBe(409)
    const eliminable = await pedir('POST', '/api/v1/actividades', cookies.coordinador,
      { titulo: 'Plan para borrar', estacaId: A })
    expect((await pedir('DELETE', `/api/v1/actividades/${eliminable.json().id}`,
      cookies.coordinador)).statusCode).toBe(204)
    expect((await pedir('GET', `/api/v1/actividades/${eliminable.json().id}`,
      cookies.coordinador)).statusCode).toBe(404)
  })
})
