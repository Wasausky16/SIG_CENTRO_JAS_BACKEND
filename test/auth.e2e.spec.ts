import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import {
  PasswordHasher,
  SessionRepository,
  UserRepository
} from '../src/modules/auth/application/ports/auth.ports'
import { EstacaRepository } from '../src/modules/estacas/application/ports/estaca.repository'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import type { UserRole } from '../src/modules/auth/domain/auth.domain'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'
import { PanelRepository } from '../src/modules/dashboard/application/ports/panel.repository'

const ORIGIN = 'http://localhost:4000'
const PASSWORD = 'una-clave-larga-de-prueba'

describe('Autenticación y autorización (HTTP)', () => {
  let app: NestFastifyApplication
  const users = new InMemoryUsers()
  const sessions = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4) // costo bajo solo para pruebas
  const audit = new InMemoryAuditRepository()

  const seed = async (email: string, role: UserRole) =>
    users.create({
      email,
      displayName: `Usuario ${role}`,
      passwordHash: await hasher.hash(PASSWORD),
      role,
      mustChangePassword: false
    })

  const login = (email: string, password = PASSWORD) =>
    app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { email, password }
    })

  const cookieFrom = (res: { headers: Record<string, unknown> }) => {
    const raw = res.headers['set-cookie']
    const first = Array.isArray(raw) ? raw[0] : String(raw)
    return first.split(';')[0]
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository)
      .useValue(users)
      .overrideProvider(SessionRepository)
      .useValue(sessions)
      .overrideProvider(PasswordHasher)
      .useValue(hasher)
      .overrideProvider(AuditLogRepository)
      .useValue(audit)
      // Estacas sin BD: aquí solo se prueba autenticación y permisos.
      // Panel sin BD: aquí solo se prueban permisos y la forma de la respuesta.
      .overrideProvider(PanelRepository)
      .useValue({
        resumen: async (_scope: unknown, conFinanzas: boolean) => ({
          personas: { total: 0, participantesActivos: 0, voluntariosActivos: 0 },
          actividades: { total: 0, enCurso: 0, proximas: 0, porEstado: [], siguientes: [] },
          asistencia: { registros: 0, presentes: 0, porEstado: [] },
          finanzas: conFinanzas ? { ingresos: '0.00', egresos: '0.00', balance: '0.00', mensual: [] } : null
        }),
        matriz: async () => ({ items: [], total: 0,
          totales: { presupuesto: '0.00', gastado: '0.00', asistentesMeta: 0, asistentesReales: 0 } }),
        matrizCompleta: async () => []
      })
      .overrideProvider(EstacaRepository)
      .useValue({ listar: async () => [], buscarPorNombre: async () => null, buscarPorCodigo: async () => null, crear: async () => null })
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    // Esta suite ejercita muchos logins desde la misma IP; la cuota se prueba aparte.
    const originales = { login: process.env.LOGIN_RATE_LIMIT_MAX, global: process.env.RATE_LIMIT_MAX }
    process.env.LOGIN_RATE_LIMIT_MAX = '100'
    process.env.RATE_LIMIT_MAX = '1000'
    try {
      await configureApp(app)
    } finally {
      if (originales.login === undefined) delete process.env.LOGIN_RATE_LIMIT_MAX
      else process.env.LOGIN_RATE_LIMIT_MAX = originales.login
      if (originales.global === undefined) delete process.env.RATE_LIMIT_MAX
      else process.env.RATE_LIMIT_MAX = originales.global
    }
    await app.init()
    await app.getHttpAdapter().getInstance().ready()

    await seed('presidenta@centrojas.pe', 'presidenta')
    await seed('voluntario@centrojas.pe', 'voluntario')
    await seed('bloqueada@centrojas.pe', 'coordinador')
  })

  afterAll(async () => {
    await app.close()
  })

  it('rechaza sin sesión (401) y /health es público', async () => {
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me' })
    const health = await app.inject({ method: 'GET', url: '/health' })
    expect(me.statusCode).toBe(401)
    expect(health.statusCode).toBe(200)
  })

  it('login correcto: cookie HttpOnly + /me devuelve el usuario sin el hash', async () => {
    const res = await login('Presidenta@CentroJAS.pe')
    expect(res.statusCode).toBe(200)
    const setCookie = String(res.headers['set-cookie'])
    expect(setCookie).toMatch(/HttpOnly/i)
    expect(setCookie).toMatch(/SameSite=Lax/i)
    expect(res.json().user).not.toHaveProperty('passwordHash')

    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: cookieFrom(res) } })
    expect(me.statusCode).toBe(200)
    expect(me.json()).toMatchObject({ email: 'presidenta@centrojas.pe', role: 'presidenta' })
  })

  it('credenciales inválidas: mismo 401 para clave mala y correo inexistente', async () => {
    const badPassword = await login('presidenta@centrojas.pe', 'otra-clave-incorrecta')
    const unknown = await login('no-existe@centrojas.pe')
    expect(badPassword.statusCode).toBe(401)
    expect(unknown.statusCode).toBe(401)
    expect(badPassword.json().message).toBe(unknown.json().message)
  })

  it('bloquea la cuenta tras 5 fallos, incluso con la clave correcta', async () => {
    for (let i = 0; i < 5; i++) await login('bloqueada@centrojas.pe', 'incorrecta-incorrecta')
    const res = await login('bloqueada@centrojas.pe')
    expect(res.statusCode).toBe(401)
  })

  it('RBAC: un voluntario no puede crear Estacas (403)', async () => {
    const voluntario = await login('voluntario@centrojas.pe')
    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/v1/estacas',
      headers: { cookie: cookieFrom(voluntario), origin: ORIGIN },
      payload: { codigo: 'TST', nombre: 'Estaca de prueba' }
    })
    expect(forbidden.statusCode).toBe(403)
  })

  it('rechaza escrituras con Origin ajeno (CSRF)', async () => {
    const session = await login('presidenta@centrojas.pe')
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie: cookieFrom(session), origin: 'https://sitio-malicioso.example' }
    })
    expect(res.statusCode).toBe(403)
  })

  it('logout revoca la sesión: la misma cookie deja de servir', async () => {
    const session = await login('presidenta@centrojas.pe')
    const cookie = cookieFrom(session)
    const out = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { cookie, origin: ORIGIN }
    })
    expect(out.statusCode).toBe(204)
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(401)
  })

  it('un usuario desactivado pierde acceso en la siguiente petición', async () => {
    const user = await seed('baja@centrojas.pe', 'vicepresidente')
    const session = await login('baja@centrojas.pe')
    const cookie = cookieFrom(session)
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })).statusCode).toBe(200)

    user.isActive = false
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })).statusCode).toBe(401)
  })

  it('cambiar contraseña cierra las demás sesiones y exige la actual', async () => {
    await seed('cambio@centrojas.pe', 'vicepresidente')
    const a = cookieFrom(await login('cambio@centrojas.pe'))
    const b = cookieFrom(await login('cambio@centrojas.pe'))

    const wrong = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie: a, origin: ORIGIN },
      payload: { currentPassword: 'no-es-la-actual', newPassword: 'nueva-clave-muy-larga-1' }
    })
    expect(wrong.statusCode).toBe(400)

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie: a, origin: ORIGIN },
      payload: { currentPassword: PASSWORD, newPassword: 'nueva-clave-muy-larga-1' }
    })
    expect(ok.statusCode).toBe(204)

    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: a } })).statusCode).toBe(200)
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie: b } })).statusCode).toBe(401)
  })

  it('contraseña temporal: solo permite /me, cambiarla y salir; el resto da 403', async () => {
    const user = await seed('temporal@centrojas.pe', 'vicepresidente')
    user.mustChangePassword = true
    const cookie = cookieFrom(await login('temporal@centrojas.pe'))

    const blocked = await app.inject({ method: 'GET', url: '/api/v1/estacas', headers: { cookie } })
    expect(blocked.statusCode).toBe(403)
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(200)

    const change = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie, origin: ORIGIN },
      payload: { currentPassword: PASSWORD, newPassword: 'clave-definitiva-segura-9' }
    })
    expect(change.statusCode).toBe(204)
    const allowed = await app.inject({ method: 'GET', url: '/api/v1/estacas', headers: { cookie } })
    expect(allowed.statusCode).toBe(200)
  })

  it('valida la nueva contraseña (mínimo 12 caracteres)', async () => {
    const cookie = cookieFrom(await login('presidenta@centrojas.pe'))
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { cookie, origin: ORIGIN },
      payload: { currentPassword: PASSWORD, newPassword: 'corta' }
    })
    expect(res.statusCode).toBe(400)
  })

  it('registra una acción por autenticación sin datos personales', async () => {
    const antes = audit.items.length
    const session = await login('presidenta@centrojas.pe')
    const fallido = await login('no-existe@centrojas.pe')
    const cookie = cookieFrom(session)
    const cambio = await app.inject({ method: 'POST', url: '/api/v1/auth/change-password',
      headers: { cookie, origin: ORIGIN },
      payload: { currentPassword: PASSWORD, newPassword: 'nueva-clave-sintetica-42' } })
    const salida = await app.inject({ method: 'POST', url: '/api/v1/auth/logout',
      headers: { cookie, origin: ORIGIN } })
    expect([session.statusCode, fallido.statusCode, cambio.statusCode, salida.statusCode]).toEqual([200, 401, 204, 204])
    expect(audit.items.slice(antes).map((item) => item.action)).toEqual([
      'auth.login.success', 'auth.login.failed', 'auth.password.changed', 'auth.logout'
    ])
    expect(audit.items[antes + 1].actorUserId).toBeNull()
    expect(audit.items[antes + 3].actorUserId).toBe(audit.items[antes].actorUserId)
    expect(JSON.stringify(audit.items.slice(antes).map((item) => item.metadata))).not.toMatch(/@|password|dni/i)
  })

  it('limita la lectura de auditoría a admin y presidenta, con filtros y paginación', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/auditoria' })).statusCode).toBe(401)
    const voluntario = cookieFrom(await login('voluntario@centrojas.pe'))
    expect((await app.inject({ method: 'GET', url: '/api/v1/auditoria',
      headers: { cookie: voluntario } })).statusCode).toBe(403)
    await seed('auditora@centrojas.pe', 'presidenta')
    const presidenta = cookieFrom(await login('auditora@centrojas.pe'))
    const res = await app.inject({ method: 'GET',
      url: '/api/v1/auditoria?accion=auth.login.success&page=1&limit=2', headers: { cookie: presidenta } })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ page: 1, limit: 2 })
    expect(res.json().items).toHaveLength(2)
    expect(res.json().items.every((item: { action: string }) => item.action === 'auth.login.success')).toBe(true)
    expect((await app.inject({ method: 'GET', url: '/api/v1/auditoria?limit=101',
      headers: { cookie: presidenta } })).statusCode).toBe(400)
  })
  it('el panel exige sesión, oculta finanzas al voluntario y la plantilla es solo de gestión', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/dashboard' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/api/v1/plantilla' })).statusCode).toBe(401)
    const voluntario = cookieFrom(await login('voluntario@centrojas.pe'))
    const panelVoluntario = await app.inject({ method: 'GET', url: '/api/v1/dashboard', headers: { cookie: voluntario } })
    expect(panelVoluntario.statusCode).toBe(200)
    expect(panelVoluntario.json().finanzas).toBeNull()
    expect((await app.inject({ method: 'GET', url: '/api/v1/plantilla', headers: { cookie: voluntario } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'GET', url: '/api/v1/plantilla/exportar.csv',
      headers: { cookie: voluntario } })).statusCode).toBe(403)
    await seed('panel@centrojas.pe', 'presidenta')
    const presidenta = cookieFrom(await login('panel@centrojas.pe'))
    const panelGestion = await app.inject({ method: 'GET', url: '/api/v1/dashboard', headers: { cookie: presidenta } })
    expect(panelGestion.statusCode).toBe(200)
    expect(panelGestion.json().finanzas).not.toBeNull()
    const csv = await app.inject({ method: 'GET', url: '/api/v1/plantilla/exportar.csv', headers: { cookie: presidenta } })
    expect(csv.statusCode).toBe(200)
    expect(String(csv.headers['content-type'])).toContain('text/csv')
  })

  it('PATCH /auth/me cambia solo el nombre visible y audita sin datos personales', async () => {
    await seed('perfil@centrojas.pe', 'coordinador')
    const cookie = cookieFrom(await login('perfil@centrojas.pe'))
    const headers = { cookie, origin: ORIGIN }
    const ok = await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers,
      payload: { displayName: 'Nombre Nuevo Sintético' } })
    expect(ok.statusCode).toBe(200)
    expect(ok.json()).toMatchObject({ displayName: 'Nombre Nuevo Sintético', role: 'coordinador' })
    const me = await app.inject({ method: 'GET', url: '/api/v1/auth/me', headers: { cookie } })
    expect(me.json().displayName).toBe('Nombre Nuevo Sintético')
    // No se puede escalar privilegios ni cambiar el correo desde el perfil propio.
    for (const extra of [{ role: 'admin' }, { email: 'otro@centrojas.pe' }, { stakeId: null }]) {
      const res = await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers,
        payload: { displayName: 'Nombre Nuevo Sintético', ...extra } })
      expect(res.statusCode).toBe(400)
    }
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers,
      payload: { displayName: 'ab' } })).statusCode).toBe(400)
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers: { cookie, origin: 'http://malo.test' },
      payload: { displayName: 'Nombre Nuevo Sintético' } })).statusCode).toBe(403)
    expect((await app.inject({ method: 'PATCH', url: '/api/v1/auth/me', headers: { origin: ORIGIN },
      payload: { displayName: 'Nombre Nuevo Sintético' } })).statusCode).toBe(401)
    const accion = audit.items.filter((i) => i.action === 'auth.perfil.editado')
    expect(accion).toHaveLength(1)
    expect(JSON.stringify(accion[0].metadata)).toBe('{"campos":["displayName"]}')
  })
})
