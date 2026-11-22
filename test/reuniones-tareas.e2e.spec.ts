import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { StakeScope, UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { ReunionRepository, type DatosAcuerdo, type DatosReunion,
  type FiltroReuniones } from '../src/modules/reuniones/application/ports/reunion.repository'
import type { Acuerdo, Reunion } from '../src/modules/reuniones/domain/reunion'
import { TareaRepository, TaskSyncPort, type DatosTarea,
  type FiltroTareas, type TarjetaExterna } from '../src/modules/tareas/application/ports/tarea.repository'
import type { Tarea } from '../src/modules/tareas/domain/tarea'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const P_A = '33333333-3333-4333-8333-333333333333'
const P_B = '44444444-4444-4444-8444-444444444444'
const ORIGEN = 'http://localhost:4000'
const visible = (stakeId: string | null, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && (stakeId === null || stakeId === scope.stakeId))
const editable = (stakeId: string | null, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && stakeId === scope.stakeId)
const ahora = () => new Date('2026-10-11T12:00:00.000Z')

class TareasEnMemoria extends TareaRepository {
  datos: Tarea[] = []
  async listar(f: FiltroTareas, scope: StakeScope) {
    const items = this.datos.filter((t) => visible(t.estacaId, scope) &&
      (!f.estacaId || t.estacaId === f.estacaId) && (!f.estado || t.estado === f.estado) &&
      (!f.prioridad || t.prioridad === f.prioridad) && (!f.actividadId || t.actividadId === f.actividadId) &&
      (!f.responsableId || t.responsableId === f.responsableId) &&
      (f.sincronizada === undefined || (t.syncStatus === 'sincronizada') === f.sincronizada) &&
      (!f.q || t.titulo.toLowerCase().includes(f.q.toLowerCase())))
    return { items: items.slice((f.page - 1) * f.limit, f.page * f.limit), total: items.length }
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((t) => t.id === id && visible(t.estacaId, scope)) ?? null
  }
  async crear(d: DatosTarea, _actorId: string) {
    const t: Tarea = { id: crypto.randomUUID(), titulo: d.titulo, descripcion: d.descripcion ?? null,
      responsableId: d.responsableId ?? null, actividadId: d.actividadId ?? null,
      estacaId: d.estacaId ?? null, venceEl: d.venceEl ?? null, prioridad: d.prioridad ?? 'Media',
      estado: d.estado ?? 'Pendiente', horasEstimadas: d.horasEstimadas ?? null,
      etiquetas: d.etiquetas ?? null, syncStatus: 'no_sincronizada', syncError: null,
      trelloCardId: null, trelloCardUrl: null, trelloListId: null, trelloSyncedAt: null,
      creadoEn: ahora(), actualizadoEn: ahora() }
    this.datos.push(t)
    return t
  }
  async editar(id: string, d: Partial<DatosTarea>, scope: StakeScope) {
    const t = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!t) return null
    Object.assign(t, d, { syncStatus: 'no_sincronizada', syncError: null, trelloSyncedAt: null })
    return t
  }
  async eliminar(id: string, scope: StakeScope) {
    const index = this.datos.findIndex((t) => t.id === id && editable(t.estacaId, scope))
    if (index < 0) return false
    this.datos.splice(index, 1)
    return true
  }
  async personaValida(id: string, estacaId: string | null) {
    return id === P_A && (estacaId === A || estacaId === null) ||
      id === P_B && (estacaId === B || estacaId === null)
  }
  async actividadValida(_id: string, _estacaId: string | null) { return true }
  async estacaValida(id: string) { return id === A || id === B }
  async marcarSincronizada(id: string, card: TarjetaExterna, scope: StakeScope) {
    const t = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!t) return null
    Object.assign(t, { syncStatus: 'sincronizada', syncError: null, trelloCardId: card.id,
      trelloCardUrl: card.url ?? null, trelloSyncedAt: ahora() })
    return t
  }
  async marcarFallida(id: string, error: string, scope: StakeScope) {
    const t = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!t) return null
    Object.assign(t, { syncStatus: 'fallida', syncError: error })
    return t
  }
}
class SyncFalso extends TaskSyncPort {
  tarjeta: TarjetaExterna | null = null
  async sync(_task: Tarea) {
    if (!this.tarjeta) throw new Error('Sin configuración sintética')
    return this.tarjeta
  }
}
class ReunionesEnMemoria extends ReunionRepository {
  datos: Reunion[] = []
  asistencias = new Map<string, string[]>()
  acuerdosDatos: Acuerdo[] = []
  constructor(private readonly tareas: TareasEnMemoria) { super() }
  async listar(f: FiltroReuniones, scope: StakeScope) {
    const items = this.datos.filter((r) => visible(r.estacaId, scope) &&
      (!f.estacaId || r.estacaId === f.estacaId) && (!f.tipoId || r.tipoId === f.tipoId) &&
      (!f.q || r.titulo.toLowerCase().includes(f.q.toLowerCase())))
    return { items: items.slice((f.page - 1) * f.limit, f.page * f.limit), total: items.length }
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((r) => r.id === id && visible(r.estacaId, scope)) ?? null
  }
  async crear(d: DatosReunion, _actorId: string) {
    const r: Reunion = { id: crypto.randomUUID(), titulo: d.titulo, iniciaEn: d.iniciaEn,
      tipoId: d.tipoId ?? null, estacaId: d.estacaId ?? null, lugar: d.lugar ?? null,
      liderId: d.liderId ?? null, resumen: d.resumen ?? null, proximaEl: d.proximaEl ?? null,
      creadoEn: ahora(), actualizadoEn: ahora() }
    this.datos.push(r)
    return r
  }
  async editar(id: string, d: Partial<DatosReunion>, scope: StakeScope) {
    const r = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!r) return null
    Object.assign(r, Object.fromEntries(Object.entries(d).filter(([, value]) => value !== undefined)))
    return r
  }
  async eliminar(id: string, scope: StakeScope) {
    const index = this.datos.findIndex((r) => r.id === id && editable(r.estacaId, scope))
    if (index < 0) return false
    this.datos.splice(index, 1)
    return true
  }
  async asistentes(id: string) { return this.asistencias.get(id) ?? [] }
  async asistentesDe(ids: string[]) { return new Map(ids.map((id) => [id, this.asistencias.get(id) ?? []])) }
  async acuerdosDe(ids: string[]) {
    return new Map(ids.map((id) => [id, this.acuerdosDatos.filter((a) => a.reunionId === id)]))
  }
  async reemplazarAsistentes(id: string, personas: string[], scope: StakeScope) {
    const r = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!r) return false
    this.asistencias.set(id, personas)
    return true
  }
  async acuerdos(id: string, scope: StakeScope) {
    if (!await this.buscar(id, scope)) return []
    return this.acuerdosDatos.filter((a) => a.reunionId === id)
  }
  async buscarAcuerdo(id: string, acuerdoId: string, scope: StakeScope) {
    return (await this.acuerdos(id, scope)).find((a) => a.id === acuerdoId) ?? null
  }
  async crearAcuerdo(id: string, d: DatosAcuerdo, scope: StakeScope) {
    const r = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    if (!r) return null
    const a: Acuerdo = { id: crypto.randomUUID(), reunionId: id, texto: d.texto,
      responsableId: d.responsableId, plazo: d.plazo ?? null, estado: d.estado ?? 'Pendiente',
      tareaId: null, reportadoEn: null, notaReporte: null, verificadoEn: null, creadoEn: ahora(), actualizadoEn: ahora() }
    this.acuerdosDatos.push(a)
    return a
  }
  personas = new Map<string, string>()
  async personaDeUsuario(usuarioId: string) { return this.personas.get(usuarioId) ?? null }
  private cambiar(id: string, acuerdoId: string, desde: Acuerdo['estado'][], cambio: Partial<Acuerdo>) {
    const a = this.acuerdosDatos.find((v) => v.id === acuerdoId && v.reunionId === id)
    if (!a || !desde.includes(a.estado)) return null
    Object.assign(a, cambio, { actualizadoEn: ahora() })
    return a
  }
  async reportarAcuerdo(id: string, acuerdoId: string, _usuarioId: string, nota: string | null, cuando: Date) {
    return this.cambiar(id, acuerdoId, ['Pendiente', 'En Progreso'], { estado: 'Reportado', reportadoEn: cuando, notaReporte: nota, verificadoEn: null })
  }
  async verificarAcuerdo(id: string, acuerdoId: string, _usuarioId: string, cuando: Date) {
    return this.cambiar(id, acuerdoId, ['Reportado'], { estado: 'Cumplido', verificadoEn: cuando })
  }
  async rechazarReporte(id: string, acuerdoId: string) {
    return this.cambiar(id, acuerdoId, ['Reportado'], { estado: 'En Progreso' })
  }
  async editarAcuerdo(id: string, acuerdoId: string, d: Partial<DatosAcuerdo>, scope: StakeScope) {
    const r = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    const a = this.acuerdosDatos.find((v) => v.id === acuerdoId && v.reunionId === id)
    if (!r || !a) return null
    Object.assign(a, d)
    return a
  }
  async crearTareaDeAcuerdo(id: string, acuerdoId: string, actorId: string, scope: StakeScope) {
    const r = this.datos.find((v) => v.id === id && editable(v.estacaId, scope))
    const a = this.acuerdosDatos.find((v) => v.id === acuerdoId && v.reunionId === id)
    if (!r || !a) return null
    if (a.tareaId) return 'vinculado' as const
    const t = await this.tareas.crear({ titulo: a.texto, responsableId: a.responsableId,
      venceEl: a.plazo, estacaId: r.estacaId }, actorId)
    a.tareaId = t.id
    return { tareaId: t.id }
  }
  async integrantesValidos(ids: string[], estacaId: string | null) {
    return ids.every((id) => id === P_A && (estacaId === A || estacaId === null) ||
      id === P_B && (estacaId === B || estacaId === null))
  }
  async tipoValido(_id: string) { return true }
  async estacaValida(id: string) { return id === A || id === B }
}

describe('reuniones y tareas (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const tareas = new TareasEnMemoria()
  const reuniones = new ReunionesEnMemoria(tareas)
  const sync = new SyncFalso()
  const cookies: Record<string, string> = {}
  const usuarioIds: Record<string, string> = {}
  const pedir = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string,
    cookie?: string, payload?: object) => app.inject({ method, url,
    headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .overrideProvider(ReunionRepository).useValue(reuniones)
      .overrideProvider(TareaRepository).useValue(tareas)
      .overrideProvider(TaskSyncPort).useValue(sync)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [
      ['admin', null], ['presidenta', null], ['coordinador', A], ['lectura', A], ['sinestaca', null]
    ] as const) {
      const role: UserRole = rol === 'sinestaca' ? 'coordinador' : rol
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role, passwordHash: await hasher.hash('clave-sintetica-segura-1'), mustChangePassword: false })
      usuario.stakeId = estacaId
      usuarioIds[rol] = usuario.id
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: usuario.email, password: 'clave-sintetica-segura-1' })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('aplica sesión y rol en cada ruta', async () => {
    const id = crypto.randomUUID()
    const rutas = [
      ['GET', '/api/v1/reuniones'], ['GET', `/api/v1/reuniones/${id}`],
      ['POST', '/api/v1/reuniones'], ['PATCH', `/api/v1/reuniones/${id}`],
      ['DELETE', `/api/v1/reuniones/${id}`], ['PUT', `/api/v1/reuniones/${id}/asistentes`],
      ['GET', `/api/v1/reuniones/${id}/acuerdos`], ['POST', `/api/v1/reuniones/${id}/acuerdos`],
      ['PATCH', `/api/v1/reuniones/${id}/acuerdos/${id}`],
      ['POST', `/api/v1/reuniones/${id}/acuerdos/${id}/crear-tarea`],
      ['POST', `/api/v1/reuniones/${id}/acuerdos/${id}/reportar`],
      ['POST', `/api/v1/reuniones/${id}/acuerdos/${id}/verificar`],
      ['POST', `/api/v1/reuniones/${id}/acuerdos/${id}/rechazar-reporte`],
      ['GET', '/api/v1/tareas'], ['GET', `/api/v1/tareas/${id}`],
      ['POST', '/api/v1/tareas'], ['PATCH', `/api/v1/tareas/${id}`],
      ['DELETE', `/api/v1/tareas/${id}`], ['POST', `/api/v1/tareas/${id}/sincronizar`]
    ] as const
    for (const [metodo, ruta] of rutas) {
      expect((await pedir(metodo, ruta)).statusCode).toBe(401)
      expect((await pedir(metodo, ruta, cookies.lectura)).statusCode).toBe(403)
    }
    expect((await pedir('GET', '/api/v1/reuniones', cookies.coordinador)).statusCode).toBe(200)
    expect((await pedir('GET', '/api/v1/tareas', cookies.coordinador)).statusCode).toBe(200)
  })

  it('filtra Estacas en lecturas y escrituras de reuniones, acuerdos y tareas', async () => {
    const base = { iniciaEn: '2026-12-01T10:00:00Z' }
    const ra = await pedir('POST', '/api/v1/reuniones', cookies.coordinador,
      { ...base, titulo: 'Reunión A', estacaId: A })
    const rb = await pedir('POST', '/api/v1/reuniones', cookies.admin,
      { ...base, titulo: 'Reunión B', estacaId: B })
    expect(ra.statusCode).toBe(201)
    expect(rb.statusCode).toBe(201)
    expect((await pedir('GET', '/api/v1/reuniones', cookies.coordinador)).json().total).toBe(1)
    expect((await pedir('GET', `/api/v1/reuniones/${rb.json().id}`, cookies.coordinador)).statusCode).toBe(404)
    expect((await pedir('PATCH', `/api/v1/reuniones/${rb.json().id}`, cookies.coordinador,
      { titulo: 'Cambio' })).statusCode).toBe(404)
    expect((await pedir('POST', '/api/v1/reuniones', cookies.coordinador,
      { ...base, titulo: 'Centro' })).statusCode).toBe(403)
    expect((await pedir('PUT', `/api/v1/reuniones/${ra.json().id}/asistentes`, cookies.coordinador,
      [P_B])).statusCode).toBe(400)
    expect((await pedir('PUT', `/api/v1/reuniones/${ra.json().id}/asistentes`, cookies.coordinador,
      [P_A])).statusCode).toBe(200)
    expect((await pedir('POST', `/api/v1/reuniones/${ra.json().id}/acuerdos`, cookies.coordinador,
      { texto: 'Acuerdo inválido', responsableId: P_B })).statusCode).toBe(400)
    const aa = await pedir('POST', `/api/v1/reuniones/${ra.json().id}/acuerdos`, cookies.coordinador,
      { texto: 'Enviar informe', responsableId: P_A })
    expect(aa.statusCode).toBe(201)
    expect((await pedir('GET', `/api/v1/reuniones/${ra.json().id}/acuerdos`, cookies.coordinador))
      .json()).toHaveLength(1)
    const ta = await pedir('POST', `/api/v1/reuniones/${ra.json().id}/acuerdos/${aa.json().id}/crear-tarea`,
      cookies.coordinador)
    expect(ta.statusCode).toBe(201)
    expect((await pedir('POST', `/api/v1/reuniones/${ra.json().id}/acuerdos/${aa.json().id}/crear-tarea`,
      cookies.coordinador)).statusCode).toBe(409)
    expect((await pedir('GET', `/api/v1/tareas/${ta.json().tareaId}`, cookies.coordinador)).statusCode).toBe(200)
    expect((await pedir('PATCH', `/api/v1/reuniones/${ra.json().id}/acuerdos/${aa.json().id}`,
      cookies.coordinador, { estado: 'En Progreso' })).statusCode).toBe(200)
    expect((await pedir('GET', `/api/v1/tareas/${ta.json().tareaId}`, cookies.coordinador))
      .json().estado).toBe('Pendiente')
    const tb = await pedir('POST', '/api/v1/tareas', cookies.admin,
      { titulo: 'Tarea B', estacaId: B, responsableId: P_B })
    expect(tb.statusCode).toBe(201)
    expect((await pedir('GET', `/api/v1/tareas/${tb.json().id}`, cookies.coordinador)).statusCode).toBe(404)
    expect((await pedir('PATCH', `/api/v1/tareas/${tb.json().id}`, cookies.coordinador,
      { titulo: 'Cambio' })).statusCode).toBe(404)
    expect((await pedir('GET', '/api/v1/tareas', cookies.sinestaca)).json().total).toBe(0)
  })

  it('filtra tareas y reuniones en el servidor y lista reuniones con asistentes y acuerdos', async () => {
    const r = await pedir('POST', '/api/v1/reuniones', cookies.coordinador,
      { titulo: 'Consejo semanal', iniciaEn: '2026-12-02T10:00:00Z', estacaId: A })
    const id = r.json().id
    await pedir('PUT', `/api/v1/reuniones/${id}/asistentes`, cookies.coordinador, [P_A])
    await pedir('POST', `/api/v1/reuniones/${id}/acuerdos`, cookies.coordinador,
      { texto: 'Preparar agenda', responsableId: P_A })
    await pedir('POST', '/api/v1/reuniones', cookies.coordinador,
      { titulo: 'Otra cosa', iniciaEn: '2026-12-03T10:00:00Z', estacaId: A })
    const lista = (await pedir('GET', '/api/v1/reuniones?q=consejo', cookies.coordinador)).json()
    expect(lista.total).toBe(1)
    expect(lista.items[0].asistentes).toEqual([P_A])
    expect(lista.items[0].acuerdos).toHaveLength(1)

    await pedir('POST', '/api/v1/tareas', cookies.coordinador,
      { titulo: 'Imprimir afiches', estacaId: A, prioridad: 'Alta', responsableId: P_A })
    await pedir('POST', '/api/v1/tareas', cookies.coordinador,
      { titulo: 'Comprar refrigerios', estacaId: A, prioridad: 'Baja' })
    const alta = (await pedir('GET', '/api/v1/tareas?prioridad=Alta', cookies.coordinador)).json()
    expect(alta.items.map((t: { titulo: string }) => t.titulo)).toEqual(['Imprimir afiches'])
    expect((await pedir('GET', '/api/v1/tareas?q=refrigerios', cookies.coordinador)).json().total).toBe(1)
    const deP = (await pedir('GET', `/api/v1/tareas?responsableId=${P_A}`, cookies.coordinador)).json()
    expect(deP.items.map((t: { titulo: string }) => t.titulo)).toContain('Imprimir afiches')
    expect(deP.items.map((t: { titulo: string }) => t.titulo)).not.toContain('Comprar refrigerios')
    expect((await pedir('GET', '/api/v1/tareas?sincronizada=true', cookies.coordinador)).json().total).toBe(0)
    expect((await pedir('GET', '/api/v1/tareas?sincronizada=talvez', cookies.coordinador)).statusCode).toBe(400)
  })

  it('persiste fallo explícito y exige id real para marcar sincronizada', async () => {
    const creada = await pedir('POST', '/api/v1/tareas', cookies.coordinador,
      { titulo: 'Tarea para Trello', estacaId: A, responsableId: P_A })
    expect(creada.statusCode).toBe(201)
    const url = `/api/v1/tareas/${creada.json().id}`
    const fallo = await pedir('POST', `${url}/sincronizar`, cookies.coordinador)
    expect(fallo.statusCode).toBe(200)
    expect(fallo.json()).toMatchObject({ syncStatus: 'fallida', trelloCardId: null,
      syncError: 'Falló la sincronización con el servicio externo' })
    sync.tarjeta = { id: '' }
    expect((await pedir('POST', `${url}/sincronizar`, cookies.coordinador)).json().syncStatus).toBe('fallida')
    sync.tarjeta = { id: 'tarjeta-real-123', url: 'https://trello.example.test/card/123' }
    const exito = await pedir('POST', `${url}/sincronizar`, cookies.coordinador)
    expect(exito.json()).toMatchObject({ syncStatus: 'sincronizada', syncError: null,
      trelloCardId: 'tarjeta-real-123' })
    // Editar deja la tarea pendiente pero conserva su tarjeta: la próxima sincronización la actualiza.
    expect((await pedir('PATCH', url, cookies.coordinador,
      { estado: 'Completada' })).json()).toMatchObject({ syncStatus: 'no_sincronizada',
      trelloCardId: 'tarjeta-real-123' })
  })

  it('reporta, verifica y rechaza acuerdos: solo el responsable reporta y solo presidencia verifica, nunca lo propio', async () => {
    const r = await pedir('POST', '/api/v1/reuniones', cookies.admin, { titulo: 'Consejo', iniciaEn: '2026-12-03T10:00:00Z', estacaId: A })
    const base = `/api/v1/reuniones/${r.json().id}/acuerdos`
    const nuevo = async (texto: string) => (await pedir('POST', base, cookies.admin, { texto, responsableId: P_A, plazo: '2026-12-10' })).json().id as string
    const a1 = await nuevo('Llamar a la persona encargada')

    // Un editor que no es el responsable no puede reportar el acuerdo de otra persona.
    expect((await pedir('POST', `${base}/${a1}/reportar`, cookies.coordinador, {})).statusCode).toBe(403)
    reuniones.personas.set(usuarioIds.coordinador, P_A)
    reuniones.personas.set(usuarioIds.presidenta, P_A)

    // El responsable reporta: queda "Reportado", todavía NO cumplido.
    const reportado = await pedir('POST', `${base}/${a1}/reportar`, cookies.coordinador, { nota: 'Ya hablé con ella' })
    expect(reportado.statusCode).toBe(200)
    expect(reportado.json()).toMatchObject({ estado: 'Reportado', notaReporte: 'Ya hablé con ella', verificadoEn: null })
    expect(reportado.json().reportadoEn).toEqual(expect.any(String))
    expect((await pedir('POST', `${base}/${a1}/reportar`, cookies.coordinador, {})).statusCode).toBe(409)

    // La edición normal no puede dar por cumplido ni tocar un acuerdo reportado.
    expect((await pedir('PATCH', `${base}/${a1}`, cookies.admin, { estado: 'Cumplido' })).statusCode).toBe(400)
    expect((await pedir('PATCH', `${base}/${a1}`, cookies.admin, { texto: 'Otro texto' })).statusCode).toBe(409)

    // Verificar: un coordinador no puede; presidencia no puede verificar su propio acuerdo; la administración sí.
    expect((await pedir('POST', `${base}/${a1}/verificar`, cookies.coordinador)).statusCode).toBe(403)
    expect((await pedir('POST', `${base}/${a1}/verificar`, cookies.presidenta)).statusCode).toBe(403)
    const verificado = await pedir('POST', `${base}/${a1}/verificar`, cookies.admin)
    expect(verificado.statusCode).toBe(200)
    expect(verificado.json()).toMatchObject({ estado: 'Cumplido' })
    expect(verificado.json().verificadoEn).toEqual(expect.any(String))
    expect((await pedir('POST', `${base}/${a1}/verificar`, cookies.admin)).statusCode).toBe(409)

    // Rechazar el reporte: pide motivo y devuelve el acuerdo a "En Progreso".
    const a2 = await nuevo('Dar seguimiento el domingo')
    expect((await pedir('POST', `${base}/${a2}/verificar`, cookies.admin)).statusCode).toBe(409)
    await pedir('POST', `${base}/${a2}/reportar`, cookies.admin, {})
    expect((await pedir('POST', `${base}/${a2}/rechazar-reporte`, cookies.admin, { motivo: 'no' })).statusCode).toBe(400)
    const rechazado = await pedir('POST', `${base}/${a2}/rechazar-reporte`, cookies.admin, { motivo: 'Falta la evidencia de la llamada' })
    expect(rechazado.statusCode).toBe(200)
    expect(rechazado.json()).toMatchObject({ estado: 'En Progreso' })
  })

  it('permite editar y eliminar recursos propios sin alterar el otro estado', async () => {
    const r = await pedir('POST', '/api/v1/reuniones', cookies.coordinador,
      { titulo: 'Seguimiento', iniciaEn: '2026-12-02T10:00:00Z', estacaId: A })
    const id = r.json().id
    expect((await pedir('PATCH', `/api/v1/reuniones/${id}`, cookies.coordinador,
      { resumen: 'Revisado' })).json().resumen).toBe('Revisado')
    expect((await pedir('DELETE', `/api/v1/reuniones/${id}`, cookies.coordinador)).statusCode).toBe(204)
    expect((await pedir('GET', `/api/v1/reuniones/${id}`, cookies.coordinador)).statusCode).toBe(404)
    const t = await pedir('POST', '/api/v1/tareas', cookies.coordinador,
      { titulo: 'Temporal', estacaId: A })
    expect((await pedir('DELETE', `/api/v1/tareas/${t.json().id}`, cookies.coordinador)).statusCode).toBe(204)
    expect((await pedir('GET', `/api/v1/tareas/${t.json().id}`, cookies.coordinador)).statusCode).toBe(404)
  })
})
