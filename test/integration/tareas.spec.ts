import 'reflect-metadata'
import { activities, people, stakes, tasks } from '../../src/database/schema'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { TareaDrizzleRepository } from '../../src/modules/tareas/infrastructure/tarea.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new TareaDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }
const ids = (items: { id: string }[]) => items.map((x) => x.id).sort()

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-TA', name: 'Estaca sintética A' }, { code: 'TEST-TB', name: 'Estaca sintética B' }
  ]).returning()
  const [actividadA, actividadCentro] = await base.db.insert(activities).values([
    { code: 'ACT-2026-811', title: 'Actividad de A', stakeId: a.id },
    { code: 'ACT-2026-812', title: 'Actividad del Centro', stakeId: null }
  ]).returning()
  const [personaA, personaB, inactiva] = await base.db.insert(people).values([
    { fullName: 'Persona de A', documentNumberEncrypted: 'c1', documentNumberHash: 'i1', stakeId: a.id },
    { fullName: 'Persona de B', documentNumberEncrypted: 'c2', documentNumberHash: 'i2', stakeId: b.id },
    { fullName: 'Persona inactiva', documentNumberEncrypted: 'c3', documentNumberHash: 'i3', stakeId: a.id, isActive: false }
  ]).returning()
  const [pendiente, urgente, hecha, centro, ajena] = await base.db.insert(tasks).values([
    { title: 'Preparar salón', stakeId: a.id, status: 'Pendiente', priority: 'Media', activityId: actividadA.id, assigneePersonId: personaA.id },
    { title: 'Confirmar ponente', stakeId: a.id, status: 'En Progreso', priority: 'Urgente', syncStatus: 'sincronizada', trelloCardId: 'tarjeta-1' },
    { title: 'Entregar informe', stakeId: a.id, status: 'Completada', priority: 'Baja' },
    { title: 'Tarea del Centro', stakeId: null, status: 'Pendiente', priority: 'Alta' },
    { title: 'Tarea de otra Estaca', stakeId: b.id, status: 'Pendiente', priority: 'Alta' }
  ]).returning()
  return { a, b, actividadA, actividadCentro, personaA, personaB, inactiva, pendiente, urgente, hecha, centro, ajena,
    alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

describe('TareaDrizzleRepository (PostgreSQL)', () => {
  it('una Estaca ve sus tareas y las del Centro, no las de otra', async () => {
    const t = await datos()
    const { items, total } = await repo.listar({ page: 1, limit: 20 }, t.alcanceA)
    expect(total).toBe(4)
    expect(ids(items)).toEqual(ids([t.pendiente, t.urgente, t.hecha, t.centro]))
    expect(await repo.buscar(t.ajena.id, t.alcanceA)).toBeNull()
    expect((await repo.buscar(t.centro.id, t.alcanceA))?.id).toBe(t.centro.id)
    expect((await repo.listar({ page: 1, limit: 20 }, { kind: 'none' })).total).toBe(0)
    expect((await repo.listar({ page: 1, limit: 20 }, todo)).total).toBe(5)
  })

  it('combina estado, prioridad, responsable, actividad y texto', async () => {
    const t = await datos()
    const listar = async (filtro: object) => ids((await repo.listar({ page: 1, limit: 20, ...filtro }, t.alcanceA)).items)
    expect(await listar({ estado: 'Pendiente' })).toEqual(ids([t.pendiente, t.centro]))
    expect(await listar({ estado: 'Pendiente', prioridad: 'Media' })).toEqual([t.pendiente.id])
    expect(await listar({ prioridad: 'Urgente' })).toEqual([t.urgente.id])
    expect(await listar({ responsableId: t.personaA.id })).toEqual([t.pendiente.id])
    expect(await listar({ actividadId: t.actividadA.id })).toEqual([t.pendiente.id])
    expect(await listar({ q: 'SALON' })).toEqual([t.pendiente.id])
    expect(await listar({ q: '%' })).toEqual([])
    expect(ids((await repo.listar({ page: 1, limit: 20, estacaId: t.b.id }, todo)).items)).toEqual([t.ajena.id])
  })

  it('filtra por sincronización con Trello', async () => {
    const t = await datos()
    const listar = async (sincronizada: boolean) =>
      ids((await repo.listar({ page: 1, limit: 20, sincronizada }, t.alcanceA)).items)
    expect(await listar(true)).toEqual([t.urgente.id])
    expect(await listar(false)).toEqual(ids([t.pendiente, t.hecha, t.centro]))
  })

  it('pagina sobre el resultado filtrado sin repetir ni perder tareas', async () => {
    const t = await datos()
    const filtro = { estado: 'Pendiente' as const }
    const uno = await repo.listar({ ...filtro, page: 1, limit: 1 }, t.alcanceA)
    const dos = await repo.listar({ ...filtro, page: 2, limit: 1 }, t.alcanceA)
    expect(uno.total).toBe(2)
    expect(dos.total).toBe(2)
    expect(ids([...uno.items, ...dos.items])).toEqual(ids([t.pendiente, t.centro]))
    expect((await repo.listar({ ...filtro, page: 3, limit: 1 }, t.alcanceA)).items).toEqual([])
  })

  it('no edita, sincroniza ni borra lo de otra Estaca ni lo del Centro', async () => {
    const t = await datos()
    expect(await repo.editar(t.ajena.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.editar(t.centro.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.marcarSincronizada(t.ajena.id, { id: 'x' }, t.alcanceA)).toBeNull()
    expect(await repo.marcarFallida(t.ajena.id, 'error', t.alcanceA)).toBeNull()
    expect(await repo.eliminar(t.ajena.id, t.alcanceA)).toBe(false)
    expect(await repo.eliminar(t.centro.id, t.alcanceA)).toBe(false)
    expect((await repo.buscar(t.ajena.id, todo))?.titulo).toBe('Tarea de otra Estaca')
    expect(await repo.eliminar(t.hecha.id, t.alcanceA)).toBe(true)
  })

  it('al editar queda pendiente de sincronizar pero conserva la tarjeta de Trello', async () => {
    const t = await datos()
    const editada = await repo.editar(t.urgente.id, { titulo: 'Confirmar ponente invitado' }, t.alcanceA)
    expect(editada).toMatchObject({ titulo: 'Confirmar ponente invitado', syncStatus: 'no_sincronizada',
      syncError: null, trelloSyncedAt: null, trelloCardId: 'tarjeta-1' })
  })

  it('registra la sincronización exitosa y la fallida con su motivo', async () => {
    const t = await datos()
    const ok = await repo.marcarSincronizada(t.pendiente.id, { id: 'tarjeta-9', url: 'https://trello.test/c/9', listId: 'lista-1' }, t.alcanceA)
    expect(ok).toMatchObject({ syncStatus: 'sincronizada', syncError: null, trelloCardId: 'tarjeta-9',
      trelloCardUrl: 'https://trello.test/c/9', trelloListId: 'lista-1' })
    expect(ok?.trelloSyncedAt).toBeInstanceOf(Date)
    const fallo = await repo.marcarFallida(t.pendiente.id, 'Trello no respondió', t.alcanceA)
    expect(fallo).toMatchObject({ syncStatus: 'fallida', syncError: 'Trello no respondió', trelloSyncedAt: null })
  })

  it('valida que persona, actividad y Estaca existan, estén activas y pertenezcan a la misma Estaca', async () => {
    const t = await datos()
    expect(await repo.personaValida(t.personaA.id, t.a.id)).toBe(true)
    expect(await repo.personaValida(t.personaB.id, t.a.id)).toBe(false)
    expect(await repo.personaValida(t.inactiva.id, t.a.id)).toBe(false)
    expect(await repo.actividadValida(t.actividadA.id, t.a.id)).toBe(true)
    expect(await repo.actividadValida(t.actividadA.id, t.b.id)).toBe(false)
    expect(await repo.actividadValida(t.actividadCentro.id, null)).toBe(true)
    expect(await repo.actividadValida(t.actividadCentro.id, t.a.id)).toBe(false)
    expect(await repo.estacaValida(t.a.id)).toBe(true)
    expect(await repo.estacaValida(crypto.randomUUID())).toBe(false)
  })
})
