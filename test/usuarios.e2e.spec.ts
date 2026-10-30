import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { UserRecord, UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { EstacaRepository } from '../src/modules/estacas/application/ports/estaca.repository'
import {
  CodificadorPassword, type CambiosUsuario, type NuevoUsuario, UsuariosRepository
} from '../src/modules/usuarios/application/ports/usuarios.repository'
import { CorreoDuplicado, UltimoAdminActivo, type Usuario } from '../src/modules/usuarios/domain/usuario'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const ESTACA_TEST = '11111111-1111-4111-8111-111111111111'

const ORIGIN = 'http://localhost:4000'
const PASSWORD = 'clave-sintetica-segura-1'

class UsuariosHttpMemoria extends UsuariosRepository {
  private readonly fechas = new Map<string, Date>()
  constructor(private readonly auth: InMemoryUsers, private readonly sessions: InMemorySessions) { super() }

  private salida(fila: UserRecord): Usuario {
    const fecha = this.fechas.get(fila.id) ?? new Date()
    return {
      id: fila.id, email: fila.email, displayName: fila.displayName, role: fila.role, stakeId: fila.stakeId,
      isActive: fila.isActive, mustChangePassword: fila.mustChangePassword,
      createdAt: fecha, updatedAt: fecha
    }
  }
  async listar(page: number, limit: number) {
    const todos = [...this.auth.items.values()].map((fila) => this.salida(fila))
      .sort((a, b) => a.email.localeCompare(b.email))
    return { items: todos.slice((page - 1) * limit, page * limit), total: todos.length }
  }
  async buscarPorId(id: string) {
    const fila = await this.auth.findById(id)
    return fila ? this.salida(fila) : null
  }
  async buscarPorCorreo(email: string) {
    const fila = await this.auth.findByEmail(email)
    return fila ? this.salida(fila) : null
  }
  async crear(nuevo: NuevoUsuario) {
    if (await this.buscarPorCorreo(nuevo.email)) throw new CorreoDuplicado()
    const fila = await this.auth.create({ ...nuevo, mustChangePassword: true })
    this.fechas.set(fila.id, new Date())
    return this.salida(fila)
  }
  async editar(id: string, cambios: CambiosUsuario) {
    const fila = await this.auth.findById(id)
    if (!fila) return null
    if (cambios.email && await this.auth.findByEmail(cambios.email) &&
      cambios.email.toLowerCase() !== fila.email.toLowerCase()) throw new CorreoDuplicado()
    if (fila.role === 'admin' && fila.isActive && cambios.role && cambios.role !== 'admin' &&
      [...this.auth.items.values()].filter((u) => u.role === 'admin' && u.isActive).length <= 1) {
      throw new UltimoAdminActivo()
    }
    if (cambios.role && cambios.role !== fila.role) {
      await this.sessions.revokeAllForUser(id, new Date())
    }
    Object.assign(fila, cambios)
    return this.salida(fila)
  }
  async cambiarEstado(id: string, activo: boolean) {
    const fila = await this.auth.findById(id)
    if (!fila) return null
    if (!activo && fila.isActive && fila.role === 'admin' &&
      [...this.auth.items.values()].filter((u) => u.role === 'admin' && u.isActive).length <= 1) {
      throw new UltimoAdminActivo()
    }
    fila.isActive = activo
    if (!activo) await this.sessions.revokeAllForUser(id, new Date())
    return this.salida(fila)
  }
  async restablecerPassword(id: string, passwordHash: string) {
    const fila = await this.auth.findById(id)
    if (!fila) return null
    fila.passwordHash = passwordHash
    fila.mustChangePassword = true
    await this.sessions.revokeAllForUser(id, new Date())
    return this.salida(fila)
  }
}

describe('usuarios (HTTP)', () => {
  let app: NestFastifyApplication
  const users = new InMemoryUsers()
  const sessions = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const repo = new UsuariosHttpMemoria(users, sessions)
  let admin: UserRecord
  let presidenta: UserRecord
  let vicepresidente: UserRecord
  let voluntario: UserRecord

  const seed = (email: string, role: UserRole) => users.create({
    email, displayName: `Usuario ${role}`, role,
    passwordHash: '', mustChangePassword: false
  }).then(async (usuario) => { usuario.passwordHash = await hasher.hash(PASSWORD); return usuario })
  const cookie = (res: { headers: Record<string, unknown> }) =>
    String(res.headers['set-cookie']).split(';')[0]
  const login = async (email: string, password = PASSWORD) => cookie(await app.inject({
    method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN },
    payload: { email, password }
  }))
  const request = (method: 'GET' | 'POST' | 'PATCH', url: string, sid?: string, payload?: object) =>
    app.inject({ method, url, headers: { ...(sid ? { cookie: sid } : {}), origin: ORIGIN }, payload })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(users)
      .overrideProvider(SessionRepository).useValue(sessions)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(UsuariosRepository).useValue(repo)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .overrideProvider(CodificadorPassword).useValue({ hash: (plain: string) => hasher.hash(plain) })
      .overrideProvider(EstacaRepository).useValue({ listar: async () => [], buscarPorNombre: async () => null, crear: async () => null })
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    const limiteLogin = process.env.LOGIN_RATE_LIMIT_MAX
    process.env.LOGIN_RATE_LIMIT_MAX = '1000'
    try { await configureApp(app) } finally {
      if (limiteLogin === undefined) delete process.env.LOGIN_RATE_LIMIT_MAX
      else process.env.LOGIN_RATE_LIMIT_MAX = limiteLogin
    }
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    admin = await seed('admin@example.test', 'admin')
    presidenta = await seed('presidenta@example.test', 'presidenta')
    vicepresidente = await seed('vicepresidente@example.test', 'vicepresidente')
    voluntario = await seed('voluntario@example.test', 'voluntario')
  })
  afterAll(async () => { await app.close() })

  it('exige sesión y rol permitido en todas las rutas', async () => {
    const rutas = [
      ['GET', '/api/v1/usuarios'], ['GET', `/api/v1/usuarios/${admin.id}`],
      ['POST', '/api/v1/usuarios'], ['PATCH', `/api/v1/usuarios/${admin.id}`],
      ['POST', `/api/v1/usuarios/${admin.id}/desactivar`],
      ['POST', `/api/v1/usuarios/${admin.id}/activar`],
      ['POST', `/api/v1/usuarios/${admin.id}/restablecer-password`]
    ] as const
    const sid = await login(voluntario.email)
    for (const [method, url] of rutas) {
      expect((await request(method, url)).statusCode).toBe(401)
      expect((await request(method, url, sid)).statusCode).toBe(403)
    }
  })

  it('lista, pagina, consulta, crea, edita y activa con sesión permitida', async () => {
    const sid = await login(admin.email)
    const lista = await request('GET', '/api/v1/usuarios?page=1&limit=2', sid)
    expect(lista.statusCode).toBe(200)
    expect(lista.json()).toMatchObject({ total: 4, page: 1, limit: 2 })
    expect(lista.json().items).toHaveLength(2)
    expect(JSON.stringify(lista.json())).not.toContain('passwordHash')

    const creado = await request('POST', '/api/v1/usuarios', sid, {
      email: 'NUEVA@example.test', displayName: 'Nueva Cuenta', role: 'lectura', stakeId: ESTACA_TEST
    })
    expect(creado.statusCode).toBe(201)
    expect(creado.json()).toMatchObject({ usuario: { email: 'nueva@example.test', mustChangePassword: true } })
    expect(creado.json().passwordTemporal.length).toBeGreaterThan(20)
    expect(JSON.stringify(creado.json())).not.toContain('passwordHash')
    const temporal = await login('nueva@example.test', creado.json().passwordTemporal as string)
    expect((await request('GET', '/api/v1/usuarios', temporal)).statusCode).toBe(403)
    const id: string = creado.json().usuario.id
    const detalle = await request('GET', `/api/v1/usuarios/${id}`, sid)
    expect(detalle.statusCode).toBe(200)
    expect(detalle.json()).not.toHaveProperty('passwordTemporal')
    const editado = await request('PATCH', `/api/v1/usuarios/${id}`, sid, { displayName: 'Actualizada' })
    expect(editado.statusCode).toBe(200)
    expect(editado.json().displayName).toBe('Actualizada')
    expect((await request('POST', `/api/v1/usuarios/${id}/desactivar`, sid)).statusCode).toBe(200)
    expect((await request('POST', `/api/v1/usuarios/${id}/activar`, sid)).statusCode).toBe(200)
  })

  it('aplica reglas de rol, cuenta propia, correo y último admin', async () => {
    const sidAdmin = await login(admin.email)
    const sidPres = await login(presidenta.email)
    const sidSec = await login(vicepresidente.email)
    expect((await request('POST', '/api/v1/usuarios', sidSec, {
      email: 'alto@example.test', displayName: 'Alto', role: 'presidenta'
    })).statusCode).toBe(403)
    expect((await request('POST', '/api/v1/usuarios', sidPres, {
      email: 'otroadmin@example.test', displayName: 'Otro Admin', role: 'admin'
    })).statusCode).toBe(403)
    expect((await request('PATCH', `/api/v1/usuarios/${vicepresidente.id}`, sidSec, { role: 'lectura', stakeId: ESTACA_TEST })).statusCode).toBe(403)
    expect((await request('POST', `/api/v1/usuarios/${vicepresidente.id}/desactivar`, sidSec)).statusCode).toBe(403)
    expect((await request('POST', '/api/v1/usuarios', sidAdmin, {
      email: 'ADMIN@EXAMPLE.TEST', displayName: 'Duplicado', role: 'lectura', stakeId: ESTACA_TEST
    })).statusCode).toBe(409)
    expect((await request('GET', '/api/v1/usuarios?limit=101', sidAdmin)).statusCode).toBe(400)
    expect((await request('GET', '/api/v1/usuarios/no-uuid', sidAdmin)).statusCode).toBe(400)
    expect((await request('POST', `/api/v1/usuarios/${admin.id}/desactivar`, sidAdmin)).statusCode).toBe(403)
    const segundo = await repo.crear({
      email: 'segundo@example.test', displayName: 'Segundo Admin', role: 'admin', stakeId: null,
      passwordHash: await hasher.hash(PASSWORD)
    })
    expect((await request('POST', `/api/v1/usuarios/${segundo.id}/desactivar`, sidAdmin)).statusCode).toBe(200)
    expect((await request('PATCH', `/api/v1/usuarios/${admin.id}`, sidPres, { role: 'lectura', stakeId: ESTACA_TEST })).statusCode).toBe(403)
  })

  it('revoca sesiones al cambiar rol y desactivar', async () => {
    const sidAdmin = await login(admin.email)
    const sidVol = await login(voluntario.email)
    const cambio = await request('PATCH', `/api/v1/usuarios/${voluntario.id}`, sidAdmin, { role: 'lectura', stakeId: ESTACA_TEST })
    expect(cambio.statusCode).toBe(200)
    expect((await request('GET', '/api/v1/auth/me', sidVol)).statusCode).toBe(401)
    const nueva = await login(voluntario.email)
    expect((await request('POST', `/api/v1/usuarios/${voluntario.id}/desactivar`, sidAdmin)).statusCode).toBe(200)
    expect((await request('GET', '/api/v1/auth/me', nueva)).statusCode).toBe(401)
  })

  it('permite solo a admin restablecer y revoca la sesión anterior', async () => {
    const sidAdmin = await login(admin.email)
    const sidAnterior = await login(vicepresidente.email)
    const sidPres = await login(presidenta.email)
    const ruta = `/api/v1/usuarios/${vicepresidente.id}/restablecer-password`
    expect((await request('POST', ruta, sidPres)).statusCode).toBe(403)
    const res = await request('POST', ruta, sidAdmin)
    expect(res.statusCode).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect(res.json().usuario.mustChangePassword).toBe(true)
    expect((await request('GET', '/api/v1/auth/me', sidAnterior)).statusCode).toBe(401)
    const ingresoAnterior = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
      headers: { origin: ORIGIN }, payload: { email: vicepresidente.email, password: PASSWORD } })
    expect(ingresoAnterior.statusCode).toBe(401)
    const ingresoTemporal = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
      headers: { origin: ORIGIN }, payload: { email: vicepresidente.email, password: res.json().passwordTemporal } })
    expect(ingresoTemporal.statusCode).toBe(200)
    expect((await request('GET', `/api/v1/usuarios/${vicepresidente.id}`, sidAdmin)).json())
      .not.toHaveProperty('passwordTemporal')
  })
})
