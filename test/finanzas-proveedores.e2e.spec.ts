import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { StakeScope, UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { TransaccionRepository, type DatosTransaccion, type FiltroTransacciones,
  type ResumenFinanciero } from '../src/modules/finanzas/application/ports/transaccion.repository'
import type { Transaccion } from '../src/modules/finanzas/domain/transaccion'
import { filaCsv } from '../src/modules/finanzas/domain/transaccion'
import { ProveedorRepository, type DatosProveedor, type FiltroProveedores } from '../src/modules/proveedores/application/ports/proveedor.repository'
import type { Cotizacion, Proveedor } from '../src/modules/proveedores/domain/proveedor'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const ORIGEN = 'http://localhost:4000'
const CLAVE = 'clave-sintetica-segura-1'
const visible = (t: Transaccion, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && (t.estacaId === null || t.estacaId === scope.stakeId))

class FinanzasEnMemoria extends TransaccionRepository {
  datos: Transaccion[] = []
  asistentes = 0
  async listar(f: FiltroTransacciones, scope: StakeScope) {
    const items = (await this.exportar(f, scope))
    return { items: items.slice((f.page - 1) * f.limit, f.page * f.limit), total: items.length }
  }
  async exportar(f: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope) {
    return this.datos.filter((t) => visible(t, scope) && (!f.estacaId || t.estacaId === f.estacaId) &&
      (!f.tipo || t.tipo === f.tipo) && (!f.desde || t.fecha >= f.desde) &&
      (!f.hasta || t.fecha <= f.hasta) && (!f.categoriaId || t.categoriaId === f.categoriaId) &&
      (!f.actividadId || t.actividadId === f.actividadId) &&
      (!f.q || t.descripcion.toLowerCase().includes(f.q.toLowerCase())))
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((t) => t.id === id && visible(t, scope)) ?? null
  }
  async crear(d: DatosTransaccion, _actorId: string) {
    const t: Transaccion = { id: crypto.randomUUID(), tipo: d.tipo, categoriaId: d.categoriaId ?? null,
      importe: d.importe, fecha: d.fecha, descripcion: d.descripcion, actividadId: d.actividadId ?? null,
      estacaId: d.estacaId ?? null, metodoPago: d.metodoPago, comprobante: d.comprobante ?? null,
      creadoEn: new Date(), actualizadoEn: new Date() }
    this.datos.push(t)
    return t
  }
  async editar(id: string, d: Partial<DatosTransaccion>, scope: StakeScope) {
    const t = await this.buscar(id, scope)
    if (t) Object.assign(t, d)
    return t
  }
  async eliminar(id: string, scope: StakeScope) {
    const t = await this.buscar(id, scope)
    if (!t) return false
    this.datos.splice(this.datos.indexOf(t), 1)
    return true
  }
  async referenciasValidas(_d: Partial<DatosTransaccion>, _estacaId: string | null) { return true }
  async resumen(f: Omit<FiltroTransacciones, 'page' | 'limit'>,
    scope: StakeScope): Promise<ResumenFinanciero> {
    const datos = await this.exportar(f, scope)
    const centimos = (tipo: 'Ingreso' | 'Egreso') => datos.filter((t) => t.tipo === tipo)
      .reduce((total, t) => {
        const [soles, centavos = ''] = t.importe.split('.')
        return total + BigInt(soles) * 100n + BigInt(centavos.padEnd(2, '0'))
      }, 0n)
    const formato = (n: bigint) => `${n < 0n ? '-' : ''}${(n < 0n ? -n : n) / 100n}.${String((n < 0n ? -n : n) % 100n).padStart(2, '0')}`
    const ingresos = centimos('Ingreso')
    const egresos = centimos('Egreso')
    return { ingresos: formato(ingresos), egresos: formato(egresos),
      balance: formato(ingresos - egresos), asistentes: this.asistentes,
      costoPorAsistente: this.asistentes ? formato(egresos / BigInt(this.asistentes)) : null }
  }
}

class ProveedoresEnMemoria extends ProveedorRepository {
  datos: Proveedor[] = []
  async listar(f: FiltroProveedores) {
    const q = f.q?.toLowerCase()
    const items = this.datos.filter((p) => (!f.categoriaId || p.categoriaId === f.categoriaId) &&
      (!q || p.nombre.toLowerCase().includes(q) || p.contacto.toLowerCase().includes(q)))
    return { items: items.slice((f.page - 1) * f.limit, f.page * f.limit), total: items.length }
  }
  async buscar(id: string) { return this.datos.find((p) => p.id === id) ?? null }
  async crear(d: DatosProveedor, _actorId: string) {
    const p: Proveedor = { id: crypto.randomUUID(), nombre: d.nombre, contacto: d.contacto,
      telefono: d.telefono, correo: d.correo ?? null, categoriaId: d.categoriaId ?? null,
      direccion: d.direccion ?? null, ruc: d.ruc ?? null, calificacion: d.calificacion ?? 5,
      notas: d.notas ?? null, cotizaciones: [], creadoEn: new Date(), actualizadoEn: new Date() }
    this.datos.push(p)
    return p
  }
  async editar(id: string, d: Partial<DatosProveedor>) {
    const p = await this.buscar(id)
    if (p) Object.assign(p, d)
    return p
  }
  async eliminar(id: string) {
    const p = await this.buscar(id)
    if (!p) return false
    this.datos.splice(this.datos.indexOf(p), 1)
    return true
  }
  async reemplazarCotizaciones(id: string, items: Omit<Cotizacion, 'id'>[]) {
    const p = await this.buscar(id)
    if (p) p.cotizaciones = items.map((c) => ({ ...c, id: crypto.randomUUID() }))
    return p
  }
  async categoriaValida(_id: string) { return true }
}

describe('finanzas y proveedores (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const finanzas = new FinanzasEnMemoria()
  const proveedores = new ProveedoresEnMemoria()
  const cookies: Record<string, string> = {}
  const pedir = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string,
    cookie?: string, payload?: object) => app.inject({
    method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload
  })
  const movimiento = (estacaId: string | null, importe: string, descripcion = 'Compra sintética') => ({
    tipo: 'Egreso', importe, fecha: '2026-10-10', descripcion, estacaId,
    metodoPago: 'Efectivo'
  })

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(new BcryptPasswordHasher(4))
      .overrideProvider(TransaccionRepository).useValue(finanzas)
      .overrideProvider(ProveedorRepository).useValue(proveedores)
      .overrideProvider(AuditLogRepository).useValue(new InMemoryAuditRepository())
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    const hasher = new BcryptPasswordHasher(4)
    for (const [rol, estacaId] of [
      ['admin', null], ['coordinador', A], ['voluntario', A], ['lectura', A], ['sinestaca', null]
    ] as const) {
      const role: UserRole = rol === 'sinestaca' ? 'coordinador' : rol
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role, passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = estacaId
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: usuario.email, password: CLAVE })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('protege cada ruta por sesión y rol', async () => {
    const id = crypto.randomUUID()
    const rutas = [
      ['GET', '/api/v1/finanzas/transacciones'], ['GET', '/api/v1/finanzas/resumen'],
      ['GET', '/api/v1/finanzas/exportar.csv'], ['POST', '/api/v1/finanzas/transacciones'],
      ['PATCH', `/api/v1/finanzas/transacciones/${id}`], ['DELETE', `/api/v1/finanzas/transacciones/${id}`],
      ['GET', '/api/v1/proveedores'], ['GET', `/api/v1/proveedores/${id}`],
      ['POST', '/api/v1/proveedores'], ['PATCH', `/api/v1/proveedores/${id}`],
      ['DELETE', `/api/v1/proveedores/${id}`], ['PUT', `/api/v1/proveedores/${id}/cotizaciones`]
    ] as const
    for (const [method, url] of rutas) {
      expect((await pedir(method, url)).statusCode).toBe(401)
      expect((await pedir(method, url, cookies.voluntario)).statusCode).toBe(403)
    }
    expect((await pedir('GET', '/api/v1/finanzas/transacciones', cookies.coordinador)).statusCode).toBe(200)
    expect((await pedir('POST', '/api/v1/finanzas/transacciones', cookies.coordinador)).statusCode).toBe(403)
    expect((await pedir('GET', '/api/v1/proveedores', cookies.admin)).statusCode).toBe(200)
  })

  it('filtra Estacas, valida importes y neutraliza fórmulas en CSV', async () => {
    const a = await pedir('POST', '/api/v1/finanzas/transacciones', cookies.admin,
      movimiento(A, '12.35', '=HIPERVINCULO()'))
    const b = await pedir('POST', '/api/v1/finanzas/transacciones', cookies.admin, movimiento(B, '3.10'))
    expect(a.statusCode).toBe(201)
    expect(b.statusCode).toBe(201)
    expect(a.json().importe).toBe('12.35')
    expect(a.json().moneda).toBe('PEN')
    expect((await pedir('GET', '/api/v1/finanzas/transacciones', cookies.coordinador)).json().total).toBe(1)
    expect((await pedir('GET', '/api/v1/finanzas/transacciones', cookies.sinestaca)).json().total).toBe(0)
    expect((await pedir('PATCH', `/api/v1/finanzas/transacciones/${b.json().id}`,
      cookies.coordinador, { importe: '5.00' })).statusCode).toBe(403)
    expect((await pedir('PATCH', `/api/v1/finanzas/transacciones/${b.json().id}`,
      cookies.admin, { importe: '0' })).statusCode).toBe(400)
    expect((await pedir('PATCH', `/api/v1/finanzas/transacciones/${a.json().id}`,
      cookies.admin, { importe: '12.35' })).statusCode).toBe(200)
    expect((await pedir('POST', '/api/v1/finanzas/transacciones', cookies.admin,
      movimiento(A, '-1'))).statusCode).toBe(400)
    const csv = await pedir('GET', '/api/v1/finanzas/exportar.csv', cookies.coordinador)
    expect(csv.statusCode).toBe(200)
    expect(csv.body).not.toContain('HIPERVINCULO')
    expect(csv.body).not.toContain(b.json().id)
    expect(csv.body).not.toContain('contacto')
    expect(filaCsv(['=1+1', '+2', '-3', '@SUM(A1)', ' texto'])).toBe(
      '"\'=1+1","\'+2","\'-3","\'@SUM(A1)"," texto"')
    expect((await pedir('DELETE', `/api/v1/finanzas/transacciones/${b.json().id}`,
      cookies.admin)).statusCode).toBe(204)
  })

  it('filtra movimientos por texto y actividad, y el resumen respeta el mismo filtro', async () => {
    const base = { tipo: 'Egreso', fecha: '2026-10-01', metodoPago: 'Efectivo', estacaId: A }
    await pedir('POST', '/api/v1/finanzas/transacciones', cookies.admin,
      { ...base, importe: '10.00', descripcion: 'Compra de pizarras' })
    await pedir('POST', '/api/v1/finanzas/transacciones', cookies.admin,
      { ...base, importe: '5.50', descripcion: 'Transporte de materiales' })
    const lista = (await pedir('GET', '/api/v1/finanzas/transacciones?q=pizarras', cookies.admin)).json()
    expect(lista.total).toBe(1)
    const resumen = (await pedir('GET', '/api/v1/finanzas/resumen?q=pizarras', cookies.admin)).json()
    expect(resumen.egresos).toBe('10.00')
    expect((await pedir('GET', '/api/v1/finanzas/transacciones?actividadId=no-es-uuid',
      cookies.admin)).statusCode).toBe(400)
    finanzas.datos = finanzas.datos.filter((t) => !['Compra de pizarras', 'Transporte de materiales'].includes(t.descripcion))
  })

  it('resume sin movimientos y con un asistente e importes decimales', async () => {
    const vacio = await pedir('GET', `/api/v1/finanzas/resumen?estacaId=${B}&desde=2026-01-01&hasta=2026-01-02`, cookies.admin)
    expect(vacio.json()).toEqual({ ingresos: '0.00', egresos: '0.00', balance: '0.00',
      asistentes: 0, costoPorAsistente: null, moneda: 'PEN' })
    finanzas.asistentes = 1
    const resumen = await pedir('GET', `/api/v1/finanzas/resumen?estacaId=${A}`, cookies.admin)
    expect(resumen.json().egresos).toBe('12.35')
    expect(resumen.json().costoPorAsistente).toBe('12.35')
  })

  it('gestiona proveedores y reemplaza cotizaciones', async () => {
    const creado = await pedir('POST', '/api/v1/proveedores', cookies.admin,
      { nombre: 'Proveedor de prueba', contacto: 'Contacto sintético', telefono: '000000000' })
    expect(creado.statusCode).toBe(201)
    const id = creado.json().id
    expect((await pedir('GET', `/api/v1/proveedores/${id}`, cookies.admin)).statusCode).toBe(200)
    expect((await pedir('PATCH', `/api/v1/proveedores/${id}`, cookies.admin,
      { nombre: 'Proveedor editado' })).json().nombre).toBe('Proveedor editado')
    expect((await pedir('PUT', `/api/v1/proveedores/${id}/cotizaciones`, cookies.admin,
      [{ servicio: 'Alquiler', precio: '15.25', unidad: 'día' }])).json().cotizaciones[0].precio).toBe('15.25')
    expect((await pedir('PATCH', `/api/v1/proveedores/${id}`, cookies.admin,
      { calificacion: 6 })).statusCode).toBe(400)
    expect((await pedir('DELETE', `/api/v1/proveedores/${id}`, cookies.admin)).statusCode).toBe(204)
    expect((await pedir('GET', `/api/v1/proveedores/${id}`, cookies.admin)).statusCode).toBe(404)
  })

  it('filtra proveedores por texto en el servidor y pagina sobre el resultado filtrado', async () => {
    for (const nombre of ['Sonido Sur', 'Catering Norte', 'Sonido Centro']) {
      expect((await pedir('POST', '/api/v1/proveedores', cookies.admin,
        { nombre, contacto: 'Contacto sintético', telefono: '000000000' })).statusCode).toBe(201)
    }
    const res = await pedir('GET', '/api/v1/proveedores?q=sonido&limit=1', cookies.admin)
    expect(res.statusCode).toBe(200)
    expect(res.json().total).toBe(2)
    expect(res.json().items).toHaveLength(1)
    expect((await pedir('GET', '/api/v1/proveedores?categoriaId=nope', cookies.admin)).statusCode).toBe(400)
  })
})
