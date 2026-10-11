import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { buildOpenApiDocument, configureApp } from '../src/bootstrap'

describe('API (HTTP)', () => {
  let app: NestFastifyApplication

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
  })

  afterAll(async () => {
    await app.close()
  })

  it('GET /health responde 200 sin tocar la BD', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' })
    expect(res.statusCode).toBe(200)
    expect(res.json()).toMatchObject({ status: 'ok' })
  })

  it('los endpoints protegidos fallan cerrado: sin sesión → 401', async () => {
    const list = await app.inject({ method: 'GET', url: '/api/v1/estacas' })
    const create = await app.inject({
      method: 'POST',
      url: '/api/v1/estacas',
      payload: { nombre: 'Prueba' }
    })
    expect(list.statusCode).toBe(401)
    expect(create.statusCode).toBe(401)
  })

  it('publica el contrato OpenAPI con las rutas versionadas', async () => {
    const document = buildOpenApiDocument(app)
    expect(Object.keys(document.paths)).toEqual(
      expect.arrayContaining(['/api/v1/estacas', '/health'])
    )
  })
})
