import 'reflect-metadata'
import { activities, stakes, users } from '../../src/database/schema'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import type { DatosSolicitud } from '../../src/modules/solicitudes-presupuesto/application/ports/solicitud-presupuesto.repository'
import { SolicitudPresupuestoDrizzleRepository } from '../../src/modules/solicitudes-presupuesto/infrastructure/solicitud-presupuesto.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new SolicitudPresupuestoDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

const solicitud = (extra: Partial<DatosSolicitud> = {}): DatosSolicitud => ({
  estacaId: null, actividadId: null, depositoAFavorDe: 'Persona sintética', cargo: 'Cargo sintético',
  organizadoPor: 'Centro sintético', fechaActividad: '2026-10-16', proposito: 'Propósito sintético',
  lugar: 'Lugar sintético', participan: 'Jóvenes sintéticos', cantidadParticipantes: 40,
  items: [{ descripcion: 'Ítem uno', monto: '0.10' }, { descripcion: 'Ítem dos', monto: '0.20' }],
  liderOrganizacion: 'Líder sintético', presidencia: 'Presidencia sintética',
  responsableComprobantes: 'Responsable sintético', ...extra
})

async function estacas() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-SA', name: 'Estaca sintética A' }, { code: 'TEST-SB', name: 'Estaca sintética B' }
  ]).returning()
  return { a, b, alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

describe('SolicitudPresupuestoDrizzleRepository (PostgreSQL)', () => {
  it('calcula el total en SQL con importes exactos y conserva el orden de los ítems', async () => {
    const creada = await repo.crear(solicitud(), await actor())
    expect(creada.total).toBe('0.30')
    expect(creada.items.map((i) => i.descripcion)).toEqual(['Ítem uno', 'Ítem dos'])
    expect(creada.estado).toBe('Solicitado')
  })

  it('genera códigos correlativos únicos por año', async () => {
    const actorId = await actor()
    const [uno, dos] = [await repo.crear(solicitud(), actorId), await repo.crear(solicitud(), actorId)]
    const anio = new Date().getUTCFullYear()
    expect(uno.codigo).toMatch(new RegExp(`^SOL-${anio}-\\d{4}$`))
    expect(dos.codigo).not.toBe(uno.codigo)
  })

  it('respeta el alcance: una Estaca ve la suya y las del Centro, no las ajenas', async () => {
    const actorId = await actor()
    const { a, b, alcanceA } = await estacas()
    const propia = await repo.crear(solicitud({ estacaId: a.id }), actorId)
    const centro = await repo.crear(solicitud(), actorId)
    const ajena = await repo.crear(solicitud({ estacaId: b.id }), actorId)
    const ids = (await repo.listar({ page: 1, limit: 20 }, alcanceA)).items.map((s) => s.id)
    expect(ids).toEqual(expect.arrayContaining([propia.id, centro.id]))
    expect(ids).not.toContain(ajena.id)
    expect(await repo.buscar(ajena.id, alcanceA)).toBeNull()
    expect(await repo.avanzar(centro.id, 'Solicitado', { estado: 'Desembolsado', fecha: '2026-10-17' }, alcanceA))
      .toBeNull()
  })

  it('solo avanza desde el estado esperado y registra la rendición', async () => {
    const creada = await repo.crear(solicitud(), await actor())
    const desembolsada = await repo.avanzar(creada.id, 'Solicitado',
      { estado: 'Desembolsado', fecha: '2026-10-17' }, todo)
    expect(desembolsada).toMatchObject({ estado: 'Desembolsado', fechaDesembolso: '2026-10-17' })
    expect(await repo.avanzar(creada.id, 'Solicitado', { estado: 'Desembolsado', fecha: '2026-10-18' }, todo))
      .toBeNull()
    const reportada = await repo.avanzar(creada.id, 'Desembolsado', { estado: 'Reportado', fecha: '2026-10-20',
      numeroComprobante: 'B001-123', notasAuditoria: 'Conforme' }, todo)
    expect(reportada).toMatchObject({ estado: 'Reportado', fechaReporte: '2026-10-20',
      numeroComprobante: 'B001-123', notasAuditoria: 'Conforme' })
  })

  it('edita reemplazando los ítems solo mientras sigue Solicitado', async () => {
    const creada = await repo.crear(solicitud(), await actor())
    const editada = await repo.editar(creada.id, solicitud({ items: [{ descripcion: 'Único', monto: '5.00' }] }), todo)
    expect(editada?.items).toHaveLength(1)
    expect(editada?.total).toBe('5.00')
    await repo.avanzar(creada.id, 'Solicitado', { estado: 'Desembolsado', fecha: '2026-10-17' }, todo)
    expect(await repo.editar(creada.id, solicitud(), todo)).toBeNull()
    expect(await repo.eliminar(creada.id, todo)).toBe(false)
  })

  it('elimina una solicitud en estado Solicitado junto con sus ítems', async () => {
    const creada = await repo.crear(solicitud(), await actor())
    expect(await repo.eliminar(creada.id, todo)).toBe(true)
    expect(await repo.buscar(creada.id, todo)).toBeNull()
  })

  it('valida que la actividad pertenezca a la misma Estaca de la solicitud', async () => {
    const { a, b } = await estacas()
    const [actividad] = await base.db.insert(activities)
      .values({ code: 'ACT-2026-901', title: 'Actividad sintética', stakeId: a.id }).returning()
    expect(await repo.referenciasValidas({ actividadId: actividad.id }, a.id)).toBe(true)
    expect(await repo.referenciasValidas({ actividadId: actividad.id }, b.id)).toBe(false)
    expect(await repo.referenciasValidas({ actividadId: actividad.id }, null)).toBe(false)
  })

  it('filtra por estado y por texto sin distinguir acentos', async () => {
    const actorId = await actor()
    const uno = await repo.crear(solicitud({ proposito: 'Taller de liderazgo' }), actorId)
    await repo.crear(solicitud({ proposito: 'Otra cosa' }), actorId)
    await repo.avanzar(uno.id, 'Solicitado', { estado: 'Desembolsado', fecha: '2026-10-17' }, todo)
    expect((await repo.listar({ page: 1, limit: 20, estado: 'Desembolsado' }, todo)).total).toBe(1)
    expect((await repo.listar({ page: 1, limit: 20, q: 'LIDERAZGÓ' }, todo)).items.map((s) => s.id)).toEqual([uno.id])
  })
})

async function actor() {
  const [u] = await base.db.insert(users).values({
    email: `sintetico-${crypto.randomUUID()}@prueba.local`, displayName: 'Actor sintético',
    passwordHash: 'hash-sintetico', role: 'admin'
  }).returning({ id: users.id })
  return u.id
}
