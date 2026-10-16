import 'reflect-metadata'
import { activities, financialTransactions, people, stakes, users } from '../../src/database/schema'
import { ActividadDrizzleRepository } from '../../src/modules/actividades/infrastructure/actividad.drizzle.repository'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new ActividadDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-AA', name: 'Estaca sintética A' }, { code: 'TEST-AB', name: 'Estaca sintética B' }
  ]).returning()
  const [usuario] = await base.db.insert(users).values({
    email: 'actividades@example.test', displayName: 'Usuario sintético', passwordHash: 'hash', role: 'admin'
  }).returning()
  const filas = await base.db.insert(activities).values([
    { code: 'ACT-2026-801', title: 'Planificada de A', stakeId: a.id, status: 'Planificada', startDate: '2026-10-01', budgetEstimated: '100.00' },
    { code: 'ACT-2026-802', title: 'En curso de A', stakeId: a.id, status: 'En Curso', startDate: '2026-10-10' },
    { code: 'ACT-2026-803', title: 'Del Centro', stakeId: null, status: 'Planificada', startDate: '2026-10-20' },
    { code: 'ACT-2026-804', title: 'Planificada de B', stakeId: b.id, status: 'Planificada', startDate: '2026-10-05' }
  ]).returning()
  const [planA, cursoA, centro, planB] = filas
  const [persona] = await base.db.insert(people).values({
    fullName: 'Persona sintética', documentNumberEncrypted: 'cifrado', documentNumberHash: 'indice', stakeId: a.id
  }).returning()
  return { a, b, usuario, planA, cursoA, centro, planB, persona, alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

describe('ActividadDrizzleRepository (PostgreSQL)', () => {
  it('una Estaca ve sus actividades y las del Centro, ordenadas por inicio, y no las de otra', async () => {
    const t = await datos()
    const { items, total } = await repo.listar({ page: 1, limit: 20 }, t.alcanceA)
    expect(total).toBe(3)
    expect(items.map((x) => x.id)).toEqual([t.planA.id, t.cursoA.id, t.centro.id])
    expect(await repo.buscar(t.planB.id, t.alcanceA)).toBeNull()
    expect((await repo.listar({ page: 1, limit: 20 }, { kind: 'none' })).total).toBe(0)
    expect((await repo.listar({ page: 1, limit: 20 }, todo)).total).toBe(4)
  })

  it('combina estado y rango de fechas y pagina sobre el resultado filtrado', async () => {
    const t = await datos()
    const filtro = { estado: 'Planificada' as const, desde: '2026-10-01', hasta: '2026-10-31' }
    const pagina1 = await repo.listar({ ...filtro, page: 1, limit: 1 }, t.alcanceA)
    expect(pagina1.total).toBe(2)
    expect(pagina1.items.map((x) => x.id)).toEqual([t.planA.id])
    expect((await repo.listar({ ...filtro, page: 2, limit: 1 }, t.alcanceA)).items.map((x) => x.id)).toEqual([t.centro.id])
    expect((await repo.listar({ page: 1, limit: 20, desde: '2026-10-06', hasta: '2026-10-15' }, todo)).items.map((x) => x.id))
      .toEqual([t.cursoA.id])
    expect((await repo.listar({ page: 1, limit: 20, estacaId: t.b.id }, todo)).items.map((x) => x.id)).toEqual([t.planB.id])
  })

  it('el gastado sale de los egresos reales de la actividad, nunca de los ingresos', async () => {
    const t = await datos()
    await base.db.insert(financialTransactions).values([
      { type: 'Egreso', amount: '0.10', occurredOn: '2026-10-02', description: 'Gasto 1', activityId: t.planA.id, stakeId: t.a.id, paymentMethod: 'Efectivo' },
      { type: 'Egreso', amount: '0.20', occurredOn: '2026-10-03', description: 'Gasto 2', activityId: t.planA.id, stakeId: t.a.id, paymentMethod: 'Efectivo' },
      { type: 'Ingreso', amount: '500.00', occurredOn: '2026-10-03', description: 'No cuenta', activityId: t.planA.id, stakeId: t.a.id, paymentMethod: 'Efectivo' }
    ])
    expect((await repo.buscar(t.planA.id, t.alcanceA))?.gastado).toBe('0.30')
    expect((await repo.buscar(t.cursoA.id, t.alcanceA))?.gastado).toBe('0.00')
  })

  it('genera códigos únicos y consecutivos aunque se creen a la vez', async () => {
    const t = await datos()
    await base.db.delete(activities)
    const creadas = await Promise.all(Array.from({ length: 6 }, (_, i) =>
      repo.crear({ titulo: `Actividad concurrente ${i}`, estacaId: t.a.id }, t.usuario.id)))
    const anio = new Date().getUTCFullYear()
    const codigos = creadas.map((x) => x.codigo).sort()
    expect(new Set(codigos).size).toBe(6)
    expect(codigos).toEqual(Array.from({ length: 6 }, (_, i) => `ACT-${anio}-${String(i + 1).padStart(3, '0')}`))
  })

  it('no edita, cambia de estado ni borra lo de otra Estaca ni lo del Centro', async () => {
    const t = await datos()
    expect(await repo.editar(t.planB.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.editar(t.centro.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.cambiarEstado(t.planB.id, 'Planificada', 'En Curso', t.alcanceA)).toBeNull()
    expect(await repo.eliminar(t.planB.id, t.alcanceA)).toBe(false)
    expect(await repo.eliminar(t.centro.id, t.alcanceA)).toBe(false)
    expect((await repo.buscar(t.planB.id, todo))?.titulo).toBe('Planificada de B')
    expect((await repo.editar(t.planA.id, { titulo: 'Corregida' }, t.alcanceA))?.titulo).toBe('Corregida')
  })

  it('cambia de estado solo si el estado actual coincide y borra solo planificadas', async () => {
    const t = await datos()
    expect(await repo.cambiarEstado(t.planA.id, 'En Curso', 'Finalizada', t.alcanceA)).toBeNull()
    expect((await repo.cambiarEstado(t.planA.id, 'Planificada', 'En Curso', t.alcanceA))?.estado).toBe('En Curso')
    expect(await repo.eliminar(t.planA.id, t.alcanceA)).toBe(false)
    expect(await repo.eliminar(t.centro.id, todo)).toBe(true)
    expect(await repo.buscar(t.centro.id, todo)).toBeNull()
  })

  it('reemplaza asignaciones y checklist dentro de su alcance y los deja intactos fuera de él', async () => {
    const t = await datos()
    expect(await repo.reemplazarAsignaciones(t.planA.id, [{ personaId: t.persona.id, rol: 'Coordinación' }], t.alcanceA)).toBe(true)
    expect(await repo.asignaciones(t.planA.id)).toEqual([{ personaId: t.persona.id, rol: 'Coordinación' }])
    expect(await repo.reemplazarAsignaciones(t.planA.id, [], t.alcanceA)).toBe(true)
    expect(await repo.asignaciones(t.planA.id)).toEqual([])
    expect(await repo.reemplazarAsignaciones(t.planB.id, [{ personaId: t.persona.id, rol: null }], t.alcanceA)).toBe(false)
    expect(await repo.asignaciones(t.planB.id)).toEqual([])

    const items = [{ etiqueta: 'Reservar salón', completado: true, posicion: 0 }, { etiqueta: 'Invitar', completado: false, posicion: 1 }]
    expect(await repo.reemplazarChecklist(t.planA.id, items, t.alcanceA)).toBe(true)
    expect((await repo.checklist(t.planA.id)).map(({ etiqueta, completado, posicion }) => ({ etiqueta, completado, posicion }))).toEqual(items)
    expect(await repo.reemplazarChecklist(t.planB.id, items, t.alcanceA)).toBe(false)
    expect(await repo.checklist(t.planB.id)).toEqual([])
  })
})
