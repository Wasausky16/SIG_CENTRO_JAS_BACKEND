import 'reflect-metadata'
import {
  activities, attendance, catalogItems, financialTransactions, people, stakes
} from '../../src/database/schema'
import { TransaccionDrizzleRepository } from '../../src/modules/finanzas/infrastructure/transaccion.drizzle.repository'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new TransaccionDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b, vacia] = await base.db.insert(stakes).values([
    { code: 'TEST-FA', name: 'Estaca sintética A' }, { code: 'TEST-FB', name: 'Estaca sintética B' },
    { code: 'TEST-FC', name: 'Estaca sintética sin movimientos' }
  ]).returning()
  const [categoria] = await base.db.insert(catalogItems).values({ kind: 'finance_category', label: 'Categoría sintética' }).returning()
  const [actividad] = await base.db.insert(activities).values({ code: 'ACT-2026-801', title: 'Actividad sintética', stakeId: a.id }).returning()
  const asistentes = await base.db.insert(people).values(['1', '2', '3'].map((n) => ({
    fullName: `Persona sintética ${n}`, documentNumberEncrypted: `cifrado-${n}`, documentNumberHash: `indice-${n}`, stakeId: a.id
  }))).returning()
  await base.db.insert(attendance).values([
    { activityId: actividad.id, personId: asistentes[0].id, sessionDate: '2026-10-02', status: 'Presente' },
    { activityId: actividad.id, personId: asistentes[1].id, sessionDate: '2026-10-02', status: 'Tarde' },
    { activityId: actividad.id, personId: asistentes[2].id, sessionDate: '2026-10-02', status: 'Ausente' }
  ])
  const movimiento = (tipo: 'Ingreso' | 'Egreso', importe: string, fecha: string, descripcion: string,
    extra: Partial<typeof financialTransactions.$inferInsert> = {}) =>
    ({ type: tipo, amount: importe, occurredOn: fecha, description: descripcion, paymentMethod: 'Efectivo' as const, ...extra })
  const filas = await base.db.insert(financialTransactions).values([
    movimiento('Ingreso', '100.10', '2026-10-01', 'Colecta sintética', { stakeId: a.id, categoryId: categoria.id }),
    movimiento('Egreso', '0.20', '2026-10-02', 'Compra de útiles', { stakeId: a.id, activityId: actividad.id }),
    movimiento('Egreso', '0.10', '2026-10-03', 'Útiles menores', { stakeId: a.id, activityId: actividad.id }),
    movimiento('Ingreso', '50.05', '2026-10-04', 'Aporte del Centro', { stakeId: null }),
    movimiento('Egreso', '999.99', '2026-10-05', 'Gasto de otra Estaca', { stakeId: b.id })
  ]).returning()
  const [colecta, util1, util2, centro, ajeno] = filas
  return { a, b, vacia, actividad, categoria, colecta, util1, util2, centro, ajeno,
    alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

describe('TransaccionDrizzleRepository (PostgreSQL)', () => {
  it('suma importes exactos: 0.10 + 0.20 es 0.30 y no un decimal binario', async () => {
    const t = await datos()
    const resumen = await repo.resumen({}, t.alcanceA)
    expect(resumen).toMatchObject({ ingresos: '150.15', egresos: '0.30', balance: '149.85' })
  })

  it('calcula el costo por asistente con asistencias presentes o tarde, sin dividir entre cero', async () => {
    const t = await datos()
    const resumen = await repo.resumen({}, t.alcanceA)
    expect(resumen).toMatchObject({ asistentes: 2, costoPorAsistente: '0.15' })
    // Una Estaca sin movimientos propios solo ve lo del Centro: sin egresos no hay asistentes ni costo.
    expect(await repo.resumen({}, { kind: 'stake', stakeId: t.vacia.id })).toEqual({
      ingresos: '50.05', egresos: '0.00', balance: '50.05', asistentes: 0, costoPorAsistente: null
    })
    expect(await repo.resumen({ desde: '2027-01-01' }, todo)).toEqual({
      ingresos: '0.00', egresos: '0.00', balance: '0.00', asistentes: 0, costoPorAsistente: null
    })
  })

  it('una Estaca ve lo suyo y lo del Centro, pero no lo de otra Estaca', async () => {
    const t = await datos()
    const visibles = (await repo.listar({ page: 1, limit: 20 }, t.alcanceA)).items.map((x) => x.id)
    expect(visibles.sort()).toEqual([t.colecta.id, t.util1.id, t.util2.id, t.centro.id].sort())
    expect(await repo.buscar(t.ajeno.id, t.alcanceA)).toBeNull()
    expect((await repo.buscar(t.centro.id, t.alcanceA))?.id).toBe(t.centro.id)
    const global = await repo.resumen({}, todo)
    expect(global).toMatchObject({ ingresos: '150.15', egresos: '1000.29' })
  })

  it('una Estaca no puede editar ni borrar lo de otra ni lo del Centro; el alcance total sí', async () => {
    const t = await datos()
    expect(await repo.editar(t.ajeno.id, { descripcion: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.editar(t.centro.id, { descripcion: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.eliminar(t.ajeno.id, t.alcanceA)).toBe(false)
    expect(await repo.eliminar(t.centro.id, t.alcanceA)).toBe(false)
    expect((await repo.buscar(t.ajeno.id, todo))?.descripcion).toBe('Gasto de otra Estaca')
    expect((await repo.editar(t.centro.id, { descripcion: 'Aporte corregido' }, todo))?.descripcion).toBe('Aporte corregido')
    expect(await repo.eliminar(t.ajeno.id, todo)).toBe(true)
  })

  it('combina filtros, busca sin distinguir acentos y pagina sobre el resultado filtrado', async () => {
    const t = await datos()
    const filtro = { tipo: 'Egreso' as const, desde: '2026-10-02', hasta: '2026-10-03', q: 'UTILES' }
    const primera = await repo.listar({ ...filtro, page: 1, limit: 1 }, t.alcanceA)
    expect(primera.total).toBe(2)
    expect(primera.items.map((x) => x.id)).toEqual([t.util2.id])
    const segunda = await repo.listar({ ...filtro, page: 2, limit: 1 }, t.alcanceA)
    expect(segunda.items.map((x) => x.id)).toEqual([t.util1.id])
    expect((await repo.listar({ page: 1, limit: 20, categoriaId: t.categoria.id }, t.alcanceA)).items.map((x) => x.id))
      .toEqual([t.colecta.id])
    expect((await repo.listar({ page: 1, limit: 20, actividadId: t.actividad.id }, t.alcanceA)).total).toBe(2)
    expect((await repo.listar({ page: 1, limit: 20, q: '%' }, t.alcanceA)).total).toBe(0)
  })

  it('exporta todo lo filtrado sin paginar y con el mismo alcance', async () => {
    const t = await datos()
    const exportadas = await repo.exportar({ tipo: 'Egreso' }, t.alcanceA)
    expect(exportadas.map((x) => x.id)).toEqual([t.util2.id, t.util1.id])
    expect((await repo.exportar({ tipo: 'Egreso' }, todo)).map((x) => x.id)).toEqual([t.ajeno.id, t.util2.id, t.util1.id])
  })

  it('valida referencias: actividad de otra Estaca y categoría de otro tipo se rechazan', async () => {
    const t = await datos()
    expect(await repo.referenciasValidas({ categoriaId: t.categoria.id, actividadId: t.actividad.id }, t.a.id)).toBe(true)
    expect(await repo.referenciasValidas({ actividadId: t.actividad.id }, t.b.id)).toBe(false)
    const [otroTipo] = await base.db.insert(catalogItems).values({ kind: 'volunteer_area', label: 'No es de finanzas' }).returning()
    expect(await repo.referenciasValidas({ categoriaId: otroTipo.id }, t.a.id)).toBe(false)
  })
})
