import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../../src/app.module'
import { configureApp } from '../../src/bootstrap'
import { AuditLogRepository } from '../../src/modules/auditoria/application/ports/audit-log'
import { PasswordHasher, SessionRepository, UserRepository } from '../../src/modules/auth/application/ports/auth.ports'
import type { UserRole } from '../../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../../src/modules/auth/infrastructure/security.adapters'
import { ASISTENTE_CONFIG, type ConfigAsistente } from '../../src/modules/asistente/application/config'
import { AsistenteRepository } from '../../src/modules/asistente/application/ports/asistente.repository'
import { LlmClient } from '../../src/modules/asistente/application/ports/llm.client'
import { Reloj } from '../../src/modules/asistente/application/ports/reloj'
import { ProveedorIAError, RespuestaIAInvalida } from '../../src/modules/asistente/domain/asistente'
import { InMemoryAuditRepository } from '../support/in-memory-audit'
import { InMemorySessions, InMemoryUsers } from '../support/in-memory-auth'
import { ANA, ESTACA_A, LlmFalso, LUIS, MINUTA, REUNION_A, REUNION_CENTRO, RelojFijo, RepositorioEnMemoria } from './soporte'

const ORIGEN = 'http://localhost:4000'
const CLAVE = 'clave-sintetica-segura-1'
const config: ConfigAsistente = { activo: true, modelo: 'claude-opus-5-5', maxCaracteres: 2000, cuotaDiaria: 4, topeMensualUsd: 5,
  modeloChat: 'claude-sonnet-5-5', cuotaChatDiaria: 3 }

describe('asistente de acuerdos (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const reloj = new RelojFijo()
  const repo = new RepositorioEnMemoria(reloj)
  const llm = new LlmFalso()
  const auditoria = new InMemoryAuditRepository()
  const cookies: Record<string, string> = {}
  const ids: Record<string, string> = {}
  const pedir = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: object) =>
    app.inject({ method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload })
  const analizar = (cookie: string | undefined, id = REUNION_A, texto: unknown = MINUTA) =>
    pedir('POST', `/api/v1/asistente/reuniones/${id}/analizar`, cookie, { texto } as object)

  beforeAll(async () => {
    const hasher = new BcryptPasswordHasher(4)
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(new InMemorySessions())
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(AuditLogRepository).useValue(auditoria)
      .overrideProvider(AsistenteRepository).useValue(repo)
      .overrideProvider(LlmClient).useValue(llm)
      .overrideProvider(Reloj).useValue(reloj)
      .overrideProvider(ASISTENTE_CONFIG).useValue(config)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    const limite = process.env.RATE_LIMIT_MAX
    process.env.RATE_LIMIT_MAX = '1000'
    try { await configureApp(app) } finally {
      if (limite === undefined) delete process.env.RATE_LIMIT_MAX
      else process.env.RATE_LIMIT_MAX = limite
    }
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [['admin', null], ['presidenta', null], ['coordinador', ESTACA_A], ['voluntario', ESTACA_A],
      ['lectura', ESTACA_A]] as const) {
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol, role: rol as UserRole,
        passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = estacaId
      const login = await pedir('POST', '/api/v1/auth/login', undefined, { email: usuario.email, password: CLAVE })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
      ids[rol] = usuario.id
    }
  })
  afterAll(async () => { await app.close() })
  beforeEach(() => {
    repo.ejecuciones = []
    repo.acuerdos = []
    repo.personas.clear()
    llm.configurado = true
    llm.error = null
    llm.errorChat = null
    llm.llamadas = []
    llm.llamadasChat = []
    auditoria.items.length = 0
  })

  it('exige sesión y rechaza a voluntarios y lectura en todas las rutas', async () => {
    const rutas = [['GET', '/api/v1/asistente/estado'], ['GET', '/api/v1/asistente/seguimiento'],
      ['POST', '/api/v1/asistente/chat'], ['POST', `/api/v1/asistente/reuniones/${REUNION_A}/analizar`], ['POST', `/api/v1/asistente/ejecuciones/${REUNION_A}/revision`]] as const
    for (const [metodo, ruta] of rutas) {
      expect((await pedir(metodo, ruta)).statusCode).toBe(401)
      expect((await pedir(metodo, ruta, cookies.voluntario)).statusCode).toBe(403)
      expect((await pedir(metodo, ruta, cookies.lectura)).statusCode).toBe(403)
    }
    expect(llm.llamadas).toHaveLength(0)
  })

  it('informa la disponibilidad y la cuota del usuario', async () => {
    expect((await pedir('GET', '/api/v1/asistente/estado', cookies.coordinador)).json()).toEqual({ disponible: true, motivo: null,
      modelo: 'claude-opus-5-5', maxCaracteres: 2000, cuotaDiaria: 4, usadosHoy: 0,
      modeloChat: 'claude-sonnet-5-5', cuotaChatDiaria: 3, usadosChatHoy: 0 })
    await analizar(cookies.coordinador)
    expect((await pedir('GET', '/api/v1/asistente/estado', cookies.coordinador)).json().usadosHoy).toBe(1)
    llm.configurado = false
    expect((await pedir('GET', '/api/v1/asistente/estado', cookies.coordinador)).json())
      .toMatchObject({ disponible: false, motivo: expect.stringMatching(/clave/) })
  })

  it('analiza una minuta y devuelve el borrador sin crear acuerdos', async () => {
    const respuesta = await analizar(cookies.coordinador)
    expect(respuesta.statusCode).toBe(200)
    const cuerpo = respuesta.json()
    expect(cuerpo.acuerdos).toHaveLength(2)
    expect(cuerpo.acuerdos[0]).toMatchObject({ texto: 'Enviar el informe de asistencia', responsableId: LUIS.id, plazo: '2026-11-27' })
    expect(cuerpo.acuerdos[1]).toMatchObject({ responsableId: ANA.id })
    expect(cuerpo.uso).toMatchObject({ modelo: 'claude-opus-5-5', costoEstimadoUsd: 0.018 })
    expect(cuerpo.ejecucionId).toEqual(expect.any(String))
    expect(repo.acuerdos).toEqual([])
    expect(auditoria.items.map((e) => e.action)).toContain('asistente.minuta_analizada')
    expect(JSON.stringify(auditoria.items)).not.toContain('informe de asistencia')
  })

  it('valida la entrada: cuerpo, identificador y largo de las notas', async () => {
    expect((await pedir('POST', `/api/v1/asistente/reuniones/${REUNION_A}/analizar`, cookies.admin, {})).statusCode).toBe(400)
    expect((await analizar(cookies.admin, REUNION_A, 123)).statusCode).toBe(400)
    expect((await analizar(cookies.admin, 'no-es-uuid')).statusCode).toBe(400)
    expect((await pedir('POST', `/api/v1/asistente/reuniones/${REUNION_A}/analizar`, cookies.admin,
      { texto: MINUTA, extra: 'no permitido' })).statusCode).toBe(400)
    const corta = await analizar(cookies.admin, REUNION_A, 'muy corto')
    expect(corta.statusCode).toBe(400)
    expect(corta.json().message).toMatch(/mínimo 20/)
    const larga = await analizar(cookies.admin, REUNION_A, 'x'.repeat(2001))
    expect(larga.statusCode).toBe(400)
    expect(larga.json().message).toMatch(/máximo de 2000/)
    expect(llm.llamadas).toHaveLength(0)
  })

  it('respeta el alcance: reunión inexistente 404 y el Centro solo lo edita un rol de Centro', async () => {
    expect((await analizar(cookies.admin, crypto.randomUUID())).statusCode).toBe(404)
    expect((await analizar(cookies.coordinador, REUNION_CENTRO)).statusCode).toBe(403)
    expect((await analizar(cookies.admin, REUNION_CENTRO)).statusCode).toBe(200)
    expect((await analizar(cookies.presidenta, REUNION_A)).statusCode).toBe(200)
    expect(llm.llamadas).toHaveLength(2)
  })

  it('responde 503 si el asistente no está disponible y 502 si el servicio de IA falla', async () => {
    llm.configurado = false
    const sinClave = await analizar(cookies.admin)
    expect(sinClave.statusCode).toBe(503)
    expect(sinClave.json().message).toMatch(/no está disponible/)
    llm.configurado = true
    llm.error = new ProveedorIAError('caído')
    expect((await analizar(cookies.admin)).statusCode).toBe(502)
    llm.error = new RespuestaIAInvalida()
    expect((await analizar(cookies.admin)).statusCode).toBe(502)
    llm.error = new Error('detalle interno que no debe salir')
    const interno = await analizar(cookies.admin)
    expect(interno.statusCode).toBe(502)
    expect(interno.body).not.toContain('detalle interno')
  })

  it('aplica la cuota diaria con 429 y sigue permitiendo a otros usuarios', async () => {
    for (let i = 0; i < 4; i++) expect((await analizar(cookies.admin)).statusCode).toBe(200)
    const excedida = await analizar(cookies.admin)
    expect(excedida.statusCode).toBe(429)
    expect(excedida.json().message).toMatch(/límite de 4 análisis/)
    expect((await analizar(cookies.presidenta)).statusCode).toBe(200)
  })

  it('registra la revisión solo del dueño del análisis y valida las cantidades', async () => {
    const { ejecucionId } = (await analizar(cookies.coordinador)).json()
    const url = `/api/v1/asistente/ejecuciones/${ejecucionId}/revision`
    expect((await pedir('POST', url, cookies.admin, { aceptados: 1, editados: 0, descartados: 0 })).statusCode).toBe(404)
    expect((await pedir('POST', url, cookies.coordinador, { aceptados: -1, editados: 0, descartados: 0 })).statusCode).toBe(400)
    expect((await pedir('POST', url, cookies.coordinador, { aceptados: 1, editados: 0 })).statusCode).toBe(400)
    const ok = await pedir('POST', url, cookies.coordinador, { aceptados: 2, editados: 1, descartados: 0 })
    expect(ok.statusCode).toBe(204)
    expect(ok.body).toBe('')
    expect(repo.ejecuciones[0].revision).toEqual({ aceptados: 2, editados: 1, descartados: 0 })
  })

  it('entrega el seguimiento con los recordatorios propios marcados y respeta el alcance', async () => {
    repo.personas.set(ids.coordinador, LUIS.id)
    repo.acuerdos = [
      { acuerdoId: crypto.randomUUID(), reunionId: REUNION_A, reunionTitulo: 'Consejo semanal', reunionFecha: new Date('2026-11-15T15:00:00Z'),
        texto: 'Enviar el informe', responsableId: LUIS.id, responsableNombre: LUIS.nombre, plazo: '2026-11-20', estado: 'Pendiente', reportadoEn: null, notaReporte: null },
      { acuerdoId: crypto.randomUUID(), reunionId: REUNION_CENTRO, reunionTitulo: 'Consejo del Centro', reunionFecha: new Date('2026-11-15T15:00:00Z'),
        texto: 'Revisar el presupuesto', responsableId: ANA.id, responsableNombre: ANA.nombre, plazo: null, estado: 'En Progreso', reportadoEn: null, notaReporte: null }
    ]
    const r = await pedir('GET', '/api/v1/asistente/seguimiento', cookies.coordinador)
    expect(r.statusCode).toBe(200)
    expect(r.json()).toMatchObject({ hoy: '2026-11-21', personaId: LUIS.id })
    // El coordinador de la Estaca A ve su reunión y la del Centro (lectura), con lo suyo marcado.
    expect(r.json().recordatorios.map((x: { nivel: string; esMio: boolean }) => [x.nivel, x.esMio])).toEqual([['vencido', true], ['pendiente', false]])
    expect(r.json().resumenes).toHaveLength(2)
    expect(r.json().recordatorios[0].mensaje).toMatch(/^Hola Luis:/)
    const admin = await pedir('GET', '/api/v1/asistente/seguimiento', cookies.admin)
    expect(admin.json().personaId).toBeNull()
    expect(admin.json().recordatorios.every((x: { esMio: boolean }) => !x.esMio)).toBe(true)
  })

  describe('chat de Jasito', () => {
    const chat = (cookie: string | undefined, payload: unknown) => pedir('POST', '/api/v1/asistente/chat', cookie, payload as object)

    it('responde con IA, con acciones de navegación, y no modifica datos', async () => {
      const r = await chat(cookies.coordinador, { mensaje: '¿Qué hace Seguimiento?' })
      expect(r.statusCode).toBe(200)
      expect(r.json()).toMatchObject({ modo: 'ia', aviso: null, estado: 'recordatorio', fuentes: ['guia', 'seguimiento'],
        acciones: [{ texto: 'Ir a Seguimiento semanal de acuerdos', ruta: '/seguimiento' }],
        uso: { modelo: 'claude-sonnet-5-5', tokensEntrada: 800, tokensSalida: 100 } })
      expect(llm.llamadasChat).toHaveLength(1)
      expect(repo.acuerdos).toEqual([])
      expect(repo.ejecuciones[0]).toMatchObject({ tipo: 'chat', usuarioId: ids.coordinador })
    })

    it('valida el cuerpo: mensaje obligatorio, historial bien formado y sin campos extra', async () => {
      for (const cuerpo of [{}, { mensaje: '' }, { mensaje: '   ' }, { mensaje: 5 }, { mensaje: 'x'.repeat(601) },
        { mensaje: 'hola', historial: [{ rol: 'otro', texto: 'a' }] }, { mensaje: 'hola', historial: 'no' }, { mensaje: 'hola', extra: 1 }]) {
        expect((await chat(cookies.admin, cuerpo)).statusCode).toBe(400)
      }
      expect(llm.llamadasChat).toHaveLength(0)
    })

    it('si la IA falla o se agota la cuota responde 200 en modo básico, nunca un error', async () => {
      llm.errorChat = new ProveedorIAError('caído')
      const caida = await chat(cookies.admin, { mensaje: '¿Qué hace Finanzas?' })
      expect(caida.statusCode).toBe(200)
      expect(caida.json()).toMatchObject({ modo: 'basico', uso: null, aviso: expect.stringMatching(/no respondió/) })
      expect(caida.body).not.toContain('caído')
      llm.errorChat = null
      llm.configurado = false
      expect((await chat(cookies.admin, { mensaje: 'Hola' })).json().modo).toBe('basico')
      llm.configurado = true
      repo.ejecuciones = []
      for (let i = 0; i < 3; i++) expect((await chat(cookies.presidenta, { mensaje: 'Hola' })).json().modo).toBe('ia')
      expect((await chat(cookies.presidenta, { mensaje: 'Hola' })).json().aviso).toMatch(/límite de mensajes/)
      expect((await pedir('GET', '/api/v1/asistente/estado', cookies.presidenta)).json()).toMatchObject({ usadosChatHoy: 3, cuotaChatDiaria: 3, usadosHoy: 0 })
    })

    it('el historial y los datos del usuario llegan al modelo, con el alcance de su Estaca', async () => {
      repo.acuerdos = [{ acuerdoId: crypto.randomUUID(), reunionId: REUNION_A, reunionTitulo: 'Consejo semanal', reunionFecha: new Date('2026-11-15T15:00:00Z'),
        texto: 'Reservar la capilla', responsableId: ANA.id, responsableNombre: ANA.nombre, plazo: '2026-11-20', estado: 'Pendiente', reportadoEn: null, notaReporte: null }]
      await chat(cookies.coordinador, { mensaje: '¿Qué tengo pendiente?', historial: [{ rol: 'usuario', texto: 'Hola' }, { rol: 'asistente', texto: 'Hola, soy Jasito' }] })
      expect(llm.llamadasChat[0].historial).toHaveLength(2)
      expect(llm.llamadasChat[0].datos).toContain('Reservar la capilla')
    })
  })
})
