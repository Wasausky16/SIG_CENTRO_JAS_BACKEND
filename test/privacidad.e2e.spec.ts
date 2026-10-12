import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { GestionarPrivacidad } from '../src/modules/privacidad/application/gestionar-privacidad.use-case'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const ID = '11111111-1111-4111-8111-111111111111'
const PERSONA = '22222222-2222-4222-8222-222222222222'
const ORIGEN = 'http://localhost:4000'
const solicitud = { id: ID, personaId: PERSONA, tipo: 'acceso', estado: 'recibida',
  recibidaEn: new Date('2026-10-12T12:00:00Z'), venceEn: new Date('2026-11-01T12:00:00Z'),
  resueltaEn: null, responsableId: null, motivo: null }
const consentimiento = { id: ID, personaId: PERSONA, finalidad: 'registro', versionTexto: 'v1',
  canal: 'presencial', registradoPor: ID, otorgadoEn: new Date('2026-10-12T12:00:00Z'), revocadoEn: null }

describe('privacidad (permisos HTTP)', () => {
  let app: NestFastifyApplication
  const cookies: Record<string, string> = {}
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const gestionar = {
    consentimientos: jest.fn(async () => [consentimiento]),
    registrarConsentimiento: jest.fn(async () => consentimiento),
    revocarConsentimiento: jest.fn(async () => ({ ...consentimiento, revocadoEn: new Date() })),
    crearSolicitud: jest.fn(async () => solicitud),
    solicitudes: jest.fn(async () => ({ items: [solicitud], total: 1 })),
    solicitud: jest.fn(async () => solicitud),
    asignar: jest.fn(async () => ({ ...solicitud, estado: 'en_proceso' })),
    finalizar: jest.fn(async () => ({ ...solicitud, estado: 'resuelta' })),
    acceso: jest.fn(async () => ({ personaId: PERSONA, nombreCompleto: 'Persona sintética', dni: '****0001',
      telefono: null, correo: null, fechaNacimiento: null, direccion: null, estacaId: ID }))
  }
  const pedir = (method: 'GET' | 'POST', url: string, cookie?: string, payload?: object) => app.inject({
    method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload
  })

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .overrideProvider(GestionarPrivacidad).useValue(gestionar)
      .compile()
    app = modulo.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const rol of ['admin', 'coordinador', 'lectura'] as const) {
      const user = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role: rol, passwordHash: await hasher.hash('clave-sintetica-segura-1'), mustChangePassword: false })
      user.stakeId = rol === 'admin' ? null : ID
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: user.email, password: 'clave-sintetica-segura-1' })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('exige sesión, rechaza roles sin permiso y permite el rol autorizado en cada ruta', async () => {
    const rutas = [
      ['GET', `/api/v1/privacidad/personas/${PERSONA}/consentimientos`, undefined, 200, 'coordinador'],
      ['POST', `/api/v1/privacidad/personas/${PERSONA}/consentimientos`,
        { finalidad: 'registro', versionTexto: 'v1', canal: 'presencial' }, 201, 'admin'],
      ['POST', `/api/v1/privacidad/consentimientos/${ID}/revocar`, undefined, 200, 'admin'],
      ['POST', `/api/v1/privacidad/personas/${PERSONA}/solicitudes`, { tipo: 'acceso' }, 201, 'admin'],
      ['GET', '/api/v1/privacidad/solicitudes', undefined, 200, 'coordinador'],
      ['GET', `/api/v1/privacidad/solicitudes/${ID}`, undefined, 200, 'coordinador'],
      ['POST', `/api/v1/privacidad/solicitudes/${ID}/asignar`, { responsableId: ID }, 200, 'admin'],
      ['POST', `/api/v1/privacidad/solicitudes/${ID}/resolver`, { motivo: 'Solicitud atendida' }, 200, 'admin'],
      ['POST', `/api/v1/privacidad/solicitudes/${ID}/rechazar`, { motivo: 'Motivo verificado' }, 200, 'admin'],
      ['GET', `/api/v1/privacidad/solicitudes/${ID}/acceso`, undefined, 200, 'admin']
    ] as const
    for (const [metodo, ruta, cuerpo, esperado, permitido] of rutas) {
      expect((await pedir(metodo, ruta, undefined, cuerpo)).statusCode).toBe(401)
      expect((await pedir(metodo, ruta, cookies.lectura, cuerpo)).statusCode).toBe(403)
      expect((await pedir(metodo, ruta, cookies[permitido], cuerpo)).statusCode).toBe(esperado)
    }
    expect((await pedir('POST', `/api/v1/privacidad/personas/${PERSONA}/solicitudes`,
      cookies.coordinador, { tipo: 'acceso' })).statusCode).toBe(403)
    const acceso = await pedir('GET', `/api/v1/privacidad/solicitudes/${ID}/acceso`, cookies.admin)
    expect(acceso.headers['cache-control']).toBe('no-store')
    expect(acceso.body).not.toContain('10000001')
  })
})
