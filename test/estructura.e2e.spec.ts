import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { EstacaRepository } from '../src/modules/estacas/application/ports/estaca.repository'
import { BarrioRepository } from '../src/modules/barrios/application/ports/barrio.repository'
import { CatalogoRepository } from '../src/modules/catalogos/application/ports/catalogo.repository'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { EstacaEnMemoria, BarrioEnMemoria, CatalogoEnMemoria } from './support/in-memory-estructura'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const ORIGEN = 'http://localhost:4000'
const CLAVE = 'clave-sintetica-segura-1'

describe('estructura (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const estacas = new EstacaEnMemoria()
  const barrios = new BarrioEnMemoria(estacas)
  const catalogos = new CatalogoEnMemoria()
  let admin: string
  let lectura: string

  const pedir = (method: 'GET' | 'POST' | 'PATCH', url: string, cookie?: string, payload?: object) =>
    app.inject({ method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload })
  const login = async (email: string) => {
    const res = await pedir('POST', '/api/v1/auth/login', undefined, { email, password: CLAVE })
    return String(res.headers['set-cookie']).split(';')[0]
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(EstacaRepository).useValue(estacas)
      .overrideProvider(BarrioRepository).useValue(barrios)
      .overrideProvider(CatalogoRepository).useValue(catalogos)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const role of ['admin', 'lectura'] as const) {
      await usuarios.create({ email: `${role}@example.test`, displayName: role,
        role, passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
    }
    admin = await login('admin@example.test')
    lectura = await login('lectura@example.test')
  })
  afterAll(async () => { await app.close() })

  it('exige sesión en todas las rutas y rol en las escrituras y la estructura territorial', async () => {
    const id = crypto.randomUUID()
    const rutas = [
      ['GET', '/api/v1/estacas'], ['GET', `/api/v1/estacas/${id}`],
      ['POST', '/api/v1/estacas'], ['PATCH', `/api/v1/estacas/${id}`],
      ['POST', `/api/v1/estacas/${id}/desactivar`],
      ['GET', '/api/v1/barrios'], ['POST', '/api/v1/barrios'],
      ['PATCH', `/api/v1/barrios/${id}`], ['POST', `/api/v1/barrios/${id}/desactivar`],
      ['GET', '/api/v1/catalogos'], ['POST', '/api/v1/catalogos'],
      ['PATCH', `/api/v1/catalogos/${id}`]
    ] as const
    for (const [method, url] of rutas) {
      expect((await pedir(method, url)).statusCode).toBe(401)
      // Lecturas: cualquier autenticado (un rol de Estaca sin Estaca no ve nada: lista vacía o 404).
      // Escrituras de estructura: solo roles de Centro.
      const lecturaEsperada: Record<string, number> = {
        '/api/v1/estacas': 200, '/api/v1/barrios': 200, '/api/v1/catalogos': 200
      }
      const esperado = method === 'GET'
        ? (lecturaEsperada[url] ?? 404)
        : 403
      expect((await pedir(method, url, lectura)).statusCode).toBe(esperado)
    }
  })

  it('permite el flujo completo, valida entrada, duplicados y oculta desactivados', async () => {
    const estaca = await pedir('POST', '/api/v1/estacas', admin, { codigo: 'E1', nombre: 'Estaca Uno' })
    expect(estaca.statusCode).toBe(201)
    const estacaId: string = estaca.json().id
    expect((await pedir('GET', '/api/v1/estacas', admin)).statusCode).toBe(200)
    expect((await pedir('GET', `/api/v1/estacas/${estacaId}`, admin)).statusCode).toBe(200)
    expect((await pedir('POST', '/api/v1/estacas', admin, { codigo: 'E2', nombre: 'ESTACA UNO' })).statusCode).toBe(409)
    expect((await pedir('PATCH', `/api/v1/estacas/${estacaId}`, admin, { nombre: 'Estaca Dos' })).statusCode).toBe(200)

    const barrio = await pedir('POST', '/api/v1/barrios', admin, { estacaId, nombre: 'Barrio Uno' })
    expect(barrio.statusCode).toBe(201)
    const barrioId: string = barrio.json().id
    expect((await pedir('GET', `/api/v1/barrios?estacaId=${estacaId}`, admin)).statusCode).toBe(200)
    expect((await pedir('POST', '/api/v1/barrios', admin, { estacaId, nombre: 'BARRIO UNO' })).statusCode).toBe(409)
    expect((await pedir('PATCH', `/api/v1/barrios/${barrioId}`, admin, { nombre: 'Barrio Dos' })).statusCode).toBe(200)
    expect((await pedir('POST', `/api/v1/barrios/${barrioId}/desactivar`, admin)).statusCode).toBe(200)
    expect((await pedir('GET', '/api/v1/barrios', admin)).json()).toHaveLength(0)

    const catalogo = await pedir('POST', '/api/v1/catalogos', admin,
      { tipo: 'activity_type', etiqueta: 'Tipo Uno' })
    expect(catalogo.statusCode).toBe(201)
    const catalogoId: string = catalogo.json().id
    expect((await pedir('GET', '/api/v1/catalogos?tipo=activity_type', lectura)).statusCode).toBe(200)
    expect((await pedir('POST', '/api/v1/catalogos', admin,
      { tipo: 'activity_type', etiqueta: 'TIPO UNO' })).statusCode).toBe(409)
    expect((await pedir('PATCH', `/api/v1/catalogos/${catalogoId}`, admin,
      { etiqueta: 'Tipo Dos', activo: false })).statusCode).toBe(200)
    expect((await pedir('GET', '/api/v1/catalogos?tipo=activity_type', lectura)).json()).toHaveLength(0)

    expect((await pedir('POST', `/api/v1/estacas/${estacaId}/desactivar`, admin)).statusCode).toBe(200)
    expect((await pedir('GET', '/api/v1/estacas', admin)).json()).toHaveLength(0)
    expect((await pedir('GET', '/api/v1/estacas?incluirInactivas=true', admin)).json()).toHaveLength(1)
    expect((await pedir('GET', '/api/v1/catalogos?tipo=incorrecto', lectura)).statusCode).toBe(400)
    expect((await pedir('GET', '/api/v1/barrios?estacaId=no-uuid', admin)).statusCode).toBe(400)
  })
  it('alcance por Estaca: un rol de Estaca solo ve su Estaca y sus barrios', async () => {
    const a = (await pedir('POST', '/api/v1/estacas', admin, { codigo: 'AAA', nombre: 'Estaca Alfa' })).json().id as string
    const b = (await pedir('POST', '/api/v1/estacas', admin, { codigo: 'BBB', nombre: 'Estaca Beta' })).json().id as string
    await pedir('POST', '/api/v1/barrios', admin, { estacaId: a, nombre: 'Barrio de Alfa' })
    await pedir('POST', '/api/v1/barrios', admin, { estacaId: b, nombre: 'Barrio de Beta' })

    const crear = async (email: string, role: 'coordinador' | 'voluntario', stakeId: string | null) => {
      const usuario = await usuarios.create({ email, displayName: role, role,
        passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = stakeId
      return login(email)
    }
    const coordinadorA = await crear('coord-a@example.test', 'coordinador', a)
    const sinEstaca = await crear('sin-estaca@example.test', 'voluntario', null)

    const suyas = (await pedir('GET', '/api/v1/estacas', coordinadorA)).json()
    expect(suyas.map((e: { id: string }) => e.id)).toEqual([a])
    expect((await pedir('GET', `/api/v1/estacas/${a}`, coordinadorA)).statusCode).toBe(200)
    // Una Estaca ajena responde igual que una inexistente: no revela que existe.
    expect((await pedir('GET', `/api/v1/estacas/${b}`, coordinadorA)).statusCode).toBe(404)

    const barriosVisibles = (await pedir('GET', '/api/v1/barrios', coordinadorA)).json()
    expect(barriosVisibles.map((x: { estacaId: string }) => x.estacaId)).toEqual([a])
    expect((await pedir('GET', `/api/v1/barrios?estacaId=${b}`, coordinadorA)).json()).toHaveLength(0)

    // Sin Estaca asignada: no ve nada (falla cerrado).
    expect((await pedir('GET', '/api/v1/estacas', sinEstaca)).json()).toHaveLength(0)
    expect((await pedir('GET', '/api/v1/barrios', sinEstaca)).json()).toHaveLength(0)

    // Los roles de Estaca no modifican la estructura.
    expect((await pedir('POST', '/api/v1/barrios', coordinadorA, { estacaId: a, nombre: 'Nuevo' })).statusCode).toBe(403)
    expect((await pedir('POST', '/api/v1/estacas', coordinadorA, { codigo: 'CCC', nombre: 'Estaca Gamma' })).statusCode).toBe(403)

    // Los roles de Centro ven todo.
    expect((await pedir('GET', '/api/v1/estacas', admin)).json().length).toBeGreaterThanOrEqual(2)
  })
})
