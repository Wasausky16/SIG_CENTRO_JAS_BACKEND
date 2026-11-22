import 'reflect-metadata'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { USER_ROLES, type UserRole } from '../src/modules/auth/domain/auth.domain'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'

// Política revisable por método y ruta; la tabla de grupos declara cada rol permitido.
const roles: Record<'T' | 'E' | 'C' | 'G' | 'F' | 'A' | 'L' | 'P' | 'V' | 'D', readonly UserRole[]> = {
  T: USER_ROLES,
  E: ['admin', 'presidenta', 'vicepresidente', 'coordinador'],
  C: ['admin', 'presidenta', 'vicepresidente'],
  G: ['admin', 'presidenta'],
  F: ['admin', 'presidenta', 'vicepresidente', 'coordinador'],
  A: ['admin', 'presidenta'],
  D: ['admin'],
  L: ['admin', 'presidenta', 'vicepresidente', 'coordinador', 'lectura'],
  P: ['admin', 'presidenta', 'vicepresidente', 'coordinador'],
  V: ['admin', 'presidenta', 'vicepresidente', 'coordinador', 'voluntario']
}
const matriz = {
  '/api/v1/auditoria': { get: 'A' },
  '/api/v1/auth/logout': { post: 'T' },
  '/api/v1/auth/me': { get: 'T', patch: 'T' },
  '/api/v1/dashboard': { get: 'T' },
  '/api/v1/plantilla': { get: 'E' },
  '/api/v1/plantilla/exportar.csv': { get: 'E' },
  '/api/v1/comite': { get: 'T', post: 'G' },
  '/api/v1/comite/cargos': { get: 'T', post: 'G' },
  '/api/v1/comite/cargos/{id}': { patch: 'G' },
  '/api/v1/comite/{id}': { patch: 'G', delete: 'G' },
  '/api/v1/comite/{id}/revelar-cuenta': { post: 'G' },
  '/api/v1/privacidad/personas/{personaId}/consentimientos': { get: 'P', post: 'G' },
  '/api/v1/privacidad/consentimientos/{id}/revocar': { post: 'G' },
  '/api/v1/privacidad/personas/{personaId}/solicitudes': { post: 'G' },
  '/api/v1/privacidad/solicitudes': { get: 'P' },
  '/api/v1/privacidad/solicitudes/{id}': { get: 'P' },
  '/api/v1/privacidad/solicitudes/{id}/asignar': { post: 'G' },
  '/api/v1/privacidad/solicitudes/{id}/resolver': { post: 'G' },
  '/api/v1/privacidad/solicitudes/{id}/rechazar': { post: 'G' },
  '/api/v1/privacidad/solicitudes/{id}/acceso': { get: 'G' },
  '/api/v1/auth/change-password': { post: 'T' },
  '/api/v1/estacas': { get: 'T', post: 'G' },
  '/api/v1/estacas/{id}': { get: 'T', patch: 'G' },
  '/api/v1/estacas/{id}/desactivar': { post: 'G' },
  '/api/v1/barrios': { get: 'T', post: 'G' },
  '/api/v1/barrios/{id}': { patch: 'G' },
  '/api/v1/barrios/{id}/desactivar': { post: 'G' },
  '/api/v1/catalogos': { get: 'T', post: 'G' },
  '/api/v1/catalogos/{id}': { patch: 'G' },
  '/api/v1/usuarios': { get: 'G', post: 'G' },
  '/api/v1/usuarios/{id}': { get: 'G', patch: 'G' },
  '/api/v1/usuarios/{id}/desactivar': { post: 'G' },
  '/api/v1/usuarios/{id}/activar': { post: 'G' },
  '/api/v1/usuarios/{id}/restablecer-password': { post: 'D' },
  '/api/v1/personas': { get: 'T', post: 'E' },
  '/api/v1/personas/{id}': { get: 'T', patch: 'E' },
  '/api/v1/personas/{id}/foto': { get: 'V', post: 'E', delete: 'E' },
  '/api/v1/personas/{id}/revelar-documento': { post: 'G' },
  '/api/v1/personas/{id}/desactivar': { post: 'E' },
  '/api/v1/personas/{id}/perfil-participante': { put: 'E', delete: 'E' },
  '/api/v1/personas/{id}/perfil-voluntario': { put: 'E' },
  '/api/v1/actividades': { get: 'T', post: 'E' },
  '/api/v1/actividades/{id}': { get: 'T', patch: 'E', delete: 'E' },
  '/api/v1/actividades/{id}/asignaciones': { put: 'E' },
  '/api/v1/actividades/{id}/checklist': { put: 'E' },
  '/api/v1/actividades/{id}/estado': { post: 'E' },
  '/api/v1/actividades/{id}/sesiones/{fecha}/asistencia': { put: 'E', get: 'L' },
  '/api/v1/actividades/{id}/sesiones/{fecha}/listado': { get: 'E' },
  '/api/v1/actividades/{id}/sesiones/{fecha}/reporte': { post: 'E' },
  '/api/v1/reportes-asistencia': { get: 'L' },
  '/api/v1/personas/{id}/asistencia': { get: 'T' },
  '/api/v1/finanzas/transacciones': { get: 'F', post: 'C' },
  '/api/v1/finanzas/resumen': { get: 'F' },
  '/api/v1/finanzas/exportar.csv': { get: 'F' },
  '/api/v1/finanzas/transacciones/{id}': { patch: 'C', delete: 'C' },
  '/api/v1/documentos-asistencia': { get: 'E', post: 'E' },
  '/api/v1/documentos-asistencia/{id}': { patch: 'E', delete: 'E' },
  '/api/v1/documentos-asistencia/{id}/archivo': { get: 'E' },
  '/api/v1/finanzas/solicitudes-presupuesto': { get: 'F', post: 'C' },
  '/api/v1/finanzas/solicitudes-presupuesto/{id}': { patch: 'C', delete: 'C' },
  '/api/v1/finanzas/solicitudes-presupuesto/{id}/desembolsar': { post: 'G' },
  '/api/v1/finanzas/solicitudes-presupuesto/{id}/reportar': { post: 'C' },
  '/api/v1/finanzas/solicitudes-presupuesto/{id}/rendicion': { patch: 'C' },
  '/api/v1/proveedores': { get: 'C', post: 'C' },
  '/api/v1/proveedores/{id}': { get: 'C', patch: 'C', delete: 'C' },
  '/api/v1/proveedores/{id}/cotizaciones': { put: 'C' },
  '/api/v1/reuniones': { get: 'E', post: 'E' },
  '/api/v1/reuniones/{id}': { get: 'E', patch: 'E', delete: 'E' },
  '/api/v1/reuniones/{id}/asistentes': { put: 'E' },
  '/api/v1/reuniones/{id}/acuerdos': { get: 'E', post: 'E' },
  '/api/v1/reuniones/{id}/acuerdos/{acuerdoId}': { patch: 'E' },
  '/api/v1/reuniones/{id}/acuerdos/{acuerdoId}/crear-tarea': { post: 'E' },
  '/api/v1/reuniones/{id}/acuerdos/{acuerdoId}/reportar': { post: 'E' },
  '/api/v1/reuniones/{id}/acuerdos/{acuerdoId}/verificar': { post: 'C' },
  '/api/v1/reuniones/{id}/acuerdos/{acuerdoId}/rechazar-reporte': { post: 'C' },
  '/api/v1/tareas': { get: 'E', post: 'E' },
  '/api/v1/tareas/{id}': { get: 'E', patch: 'E', delete: 'E' },
  '/api/v1/tareas/{id}/sincronizar': { post: 'E' },
  '/api/v1/asistente/estado': { get: 'E' },
  '/api/v1/asistente/seguimiento': { get: 'E' },
  '/api/v1/asistente/chat': { post: 'E' },
  '/api/v1/asistente/reuniones/{id}/analizar': { post: 'E' },
  '/api/v1/asistente/ejecuciones/{id}/revision': { post: 'E' },
  '/api/v1/integraciones/trello/config': { get: 'C', put: 'C', delete: 'C' },
  '/api/v1/integraciones/trello/probar': { post: 'C' },
  '/api/v1/integraciones/trello/listas': { get: 'C' },
  '/api/v1/integraciones/apps-script/config': { get: 'C', put: 'C' },
  '/api/v1/integraciones/apps-script/codigo': { post: 'C' },
  '/api/v1/integraciones/apps-script/sincronizar': { post: 'C' },
  '/api/v1/integraciones/google/config': { get: 'C' },
  '/api/v1/integraciones/google/autorizar': { post: 'C' },
  '/api/v1/integraciones/google/callback': { get: 'C' },
  '/api/v1/integraciones/google/desconectar': { post: 'C' },
  '/api/v1/integraciones/google/sincronizar': { post: 'C' },
  '/api/v1/integraciones/google/calendario.ics': { get: 'E' }
} as const

const ID = '11111111-1111-4111-8111-111111111111'
const ORIGIN = 'http://localhost:4000'
const PASSWORD = 'clave-sintetica-segura-1'
const openapi = JSON.parse(readFileSync(resolve('openapi/openapi.json'), 'utf8')) as {
  paths: Record<string, Record<string, { 'x-roles'?: UserRole[] }>>
}

const operaciones = Object.entries(openapi.paths).flatMap(([ruta, metodos]) =>
  Object.keys(metodos).filter((metodo) => ['get', 'post', 'put', 'patch', 'delete'].includes(metodo))
    .map((metodo) => ({ ruta, metodo })))
const protegidas = operaciones.filter(({ ruta }) => !ruta.startsWith('/health') && ruta !== '/api/v1/auth/login')

describe('matriz de permisos del contrato OpenAPI', () => {
  let app: NestFastifyApplication
  const users = new InMemoryUsers()
  const sessions = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const cookies = new Map<UserRole, string>()

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(users)
      .overrideProvider(SessionRepository).useValue(sessions)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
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
    // Un usuario por rol: la matriz se comprueba con TODOS los roles, no solo con el voluntario.
    for (const role of USER_ROLES) {
      const user = await users.create({ email: `${role}@example.test`, displayName: `Usuario ${role}`,
        role, passwordHash: await hasher.hash(PASSWORD), mustChangePassword: false })
      user.stakeId = ID
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
        headers: { origin: ORIGIN }, payload: { email: user.email, password: PASSWORD } })
      expect(login.statusCode).toBe(200)
      cookies.set(role, String(login.headers['set-cookie']).split(';')[0])
    }
  })

  afterAll(async () => { await app.close() })

  it('declara exactamente todos los métodos protegidos del contrato', () => {
    const declaradas = Object.entries(matriz).flatMap(([ruta, metodos]) =>
      Object.keys(metodos).map((metodo) => `${metodo.toUpperCase()} ${ruta}`)).sort()
    const publicadas = protegidas.map(({ metodo, ruta }) => `${metodo.toUpperCase()} ${ruta}`).sort()
    expect(declaradas).toEqual(publicadas)
  })

  it.each(protegidas)('$metodo $ruta publica en el contrato los mismos roles que aplica', ({ metodo, ruta }) => {
    const politica = (matriz as Record<string, Record<string, keyof typeof roles>>)[ruta]?.[metodo]
    // Sin x-roles basta con estar autenticado: pueden todos los roles.
    const publicados = openapi.paths[ruta][metodo]['x-roles'] ?? USER_ROLES
    expect([...publicados].sort()).toEqual([...roles[politica]].sort())
  })

  it.each(protegidas)('$metodo $ruta exige sesión y rechaza roles ajenos', async ({ metodo, ruta }) => {
    const url = ruta.replace(/\{[^}]+\}/g, ID)
    const method = metodo.toUpperCase() as 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
    const sinSesion = await app.inject({ method, url, headers: { origin: ORIGIN } })
    expect(sinSesion.statusCode).toBe(401)
    const politica = (matriz as Record<string, Record<string, keyof typeof roles>>)[ruta]?.[metodo]
    expect(politica).toBeDefined()
    // Todo rol fuera de la política recibe 403; se recorre cada rol excluido.
    for (const rol of USER_ROLES.filter((r) => !roles[politica].includes(r))) {
      const prohibida = await app.inject({ method, url, headers: { origin: ORIGIN, cookie: cookies.get(rol) } })
      expect({ rol, estado: prohibida.statusCode }).toEqual({ rol, estado: 403 })
      expect(prohibida.body).not.toMatch(/documentoCifrado|passwordHash|\b\d{8}\b/)
    }
    expect(sinSesion.body).not.toMatch(/documentoCifrado|passwordHash|\b\d{8}\b/)
  })
})
