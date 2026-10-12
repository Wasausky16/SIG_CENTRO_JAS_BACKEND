import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { loadEnv } from '../src/config/env'
import { UserRepository, SessionRepository } from '../src/modules/auth/application/ports/auth.ports'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryUsers, InMemorySessions } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

describe('Límite de intentos de login por IP (HTTP)', () => {
  let app: NestFastifyApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository)
      .useValue(new InMemoryUsers())
      .overrideProvider(SessionRepository)
      .useValue(new InMemorySessions())
      .overrideProvider(AuditLogRepository)
      .useValue(new InMemoryAuditRepository())
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('usa 10 por defecto y rechaza valores inválidos', () => {
    expect(loadEnv().LOGIN_RATE_LIMIT_MAX).toBe(10)
    expect(() => loadEnv({ ...process.env, LOGIN_RATE_LIMIT_MAX: '0' })).toThrow()
    expect(loadEnv({ ...process.env, TRUST_PROXY: undefined }).TRUST_PROXY).toBe(false)
    expect(loadEnv({ ...process.env, TRUST_PROXY: 'true' }).TRUST_PROXY).toBe(true)
    expect(() => loadEnv({ ...process.env, TRUST_PROXY: 'yes' })).toThrow()
  })

  it('responde 429 al intento 11 y mantiene otra ruta fuera de la cuota de login', async () => {
    for (let intento = 0; intento < 10; intento++) {
      const res = await app.inject({
        method: 'POST', url: '/api/v1/auth/login',
        headers: { origin: 'http://localhost:4000' },
        payload: { email: `desconocido${intento}@example.test`, password: 'clave-invalida-sintetica' }
      })
      expect(res.statusCode).toBe(401)
    }

    const excedido = await app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:4000' },
      payload: { email: 'otro@example.test', password: 'clave-invalida-sintetica' }
    })
    expect(excedido.statusCode).toBe(429)
    const otraIp = await app.inject({
      method: 'POST', url: '/api/v1/auth/login', remoteAddress: '198.51.100.2',
      headers: { origin: 'http://localhost:4000' },
      payload: { email: 'desconocido@example.test', password: 'clave-invalida-sintetica' }
    })
    expect(otraIp.statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/api/v1/auth/me' })).statusCode).toBe(401)
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200)
  })
})

describe('IP reenviada por proxy de confianza (HTTP)', () => {
  let app: NestFastifyApplication
  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(new InMemoryUsers())
      .overrideProvider(SessionRepository).useValue(new InMemorySessions())
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter({ trustProxy: true }))
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })
  afterAll(async () => { await app.close() })

  it('separa la cuota de login por la IP reenviada', async () => {
    const intento = (ip: string) => app.inject({
      method: 'POST', url: '/api/v1/auth/login',
      headers: { origin: 'http://localhost:4000', 'x-forwarded-for': ip },
      payload: { email: 'ausente@example.test', password: 'clave-sintetica-invalida' }
    })
    for (let n = 0; n < 10; n++) expect((await intento('198.51.100.10')).statusCode).toBe(401)
    expect((await intento('198.51.100.10')).statusCode).toBe(429)
    expect((await intento('198.51.100.11')).statusCode).toBe(401)
  })
})
