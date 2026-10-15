import { Inject, Injectable } from '@nestjs/common'
import { and, count, eq, isNull, ne } from 'drizzle-orm'
import { contieneTexto } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import { activities, people, stakes, tasks } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { TareaRepository, type DatosTarea, type FiltroTareas, type TarjetaExterna } from '../application/ports/tarea.repository'
import type { Tarea } from '../domain/tarea'

type Fila = typeof tasks.$inferSelect
const convertir = (f: Fila): Tarea => ({ id: f.id, titulo: f.title, descripcion: f.description,
  responsableId: f.assigneePersonId, actividadId: f.activityId, estacaId: f.stakeId,
  venceEl: f.dueDate, prioridad: f.priority, estado: f.status,
  horasEstimadas: f.estimatedHours, etiquetas: f.tags, syncStatus: f.syncStatus,
  syncError: f.syncError, trelloCardId: f.trelloCardId, trelloCardUrl: f.trelloCardUrl,
  trelloListId: f.trelloListId, trelloSyncedAt: f.trelloSyncedAt,
  creadoEn: f.createdAt, actualizadoEn: f.updatedAt })
const valores = (d: Partial<DatosTarea>) => ({
  ...(d.titulo !== undefined && { title: d.titulo }),
  ...(d.descripcion !== undefined && { description: d.descripcion }),
  ...(d.responsableId !== undefined && { assigneePersonId: d.responsableId }),
  ...(d.actividadId !== undefined && { activityId: d.actividadId }),
  ...(d.estacaId !== undefined && { stakeId: d.estacaId }),
  ...(d.venceEl !== undefined && { dueDate: d.venceEl }),
  ...(d.prioridad !== undefined && { priority: d.prioridad }),
  ...(d.estado !== undefined && { status: d.estado }),
  ...(d.horasEstimadas !== undefined && { estimatedHours: d.horasEstimadas }),
  ...(d.etiquetas !== undefined && { tags: d.etiquetas })
})

@Injectable()
export class TareaDrizzleRepository extends TareaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }
  async listar(f: FiltroTareas, scope: StakeScope) {
    const where = and(stakeFilter(tasks.stakeId, scope, { includeCenter: true }),
      f.estacaId ? eq(tasks.stakeId, f.estacaId) : undefined,
      f.estado ? eq(tasks.status, f.estado) : undefined,
      f.prioridad ? eq(tasks.priority, f.prioridad) : undefined,
      f.actividadId ? eq(tasks.activityId, f.actividadId) : undefined,
      f.responsableId ? eq(tasks.assigneePersonId, f.responsableId) : undefined,
      f.sincronizada === undefined ? undefined
        : f.sincronizada ? eq(tasks.syncStatus, 'sincronizada') : ne(tasks.syncStatus, 'sincronizada'),
      f.q ? contieneTexto(tasks.title, f.q) : undefined)
    const [filas, [total]] = await Promise.all([
      this.db.select().from(tasks).where(where).orderBy(tasks.createdAt, tasks.id)
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(tasks).where(where)
    ])
    return { items: filas.map(convertir), total: total.total }
  }
  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select().from(tasks)
      .where(and(eq(tasks.id, id), stakeFilter(tasks.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? convertir(fila) : null
  }
  async crear(datos: DatosTarea, actorId: string) {
    const [fila] = await this.db.insert(tasks).values({ ...valores(datos), title: datos.titulo,
      createdBy: actorId }).returning()
    return convertir(fila)
  }
  async editar(id: string, datos: Partial<DatosTarea>, scope: StakeScope) {
    // Se conserva la identidad de la tarjeta: editar solo deja la tarea pendiente de sincronizar,
    // y la próxima sincronización actualiza esa misma tarjeta en lugar de crear otra.
    const [fila] = await this.db.update(tasks).set({ ...valores(datos),
      syncStatus: 'no_sincronizada', syncError: null, trelloSyncedAt: null,
      updatedAt: new Date() })
      .where(and(eq(tasks.id, id), stakeFilter(tasks.stakeId, scope))).returning()
    return fila ? convertir(fila) : null
  }
  async eliminar(id: string, scope: StakeScope) {
    const [fila] = await this.db.delete(tasks)
      .where(and(eq(tasks.id, id), stakeFilter(tasks.stakeId, scope))).returning({ id: tasks.id })
    return Boolean(fila)
  }
  async personaValida(id: string, estacaId: string | null) {
    const [fila] = await this.db.select({ id: people.id }).from(people)
      .where(and(eq(people.id, id), eq(people.isActive, true), isNull(people.anonymizedAt),
        estacaId ? eq(people.stakeId, estacaId) : undefined)).limit(1)
    return Boolean(fila)
  }
  async actividadValida(id: string, estacaId: string | null) {
    const [fila] = await this.db.select({ id: activities.id }).from(activities)
      .where(and(eq(activities.id, id), estacaId ? eq(activities.stakeId, estacaId) :
        isNull(activities.stakeId))).limit(1)
    return Boolean(fila)
  }
  async estacaValida(id: string) {
    const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
      .where(and(eq(stakes.id, id), eq(stakes.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async marcarSincronizada(id: string, card: TarjetaExterna, scope: StakeScope) {
    const [fila] = await this.db.update(tasks).set({ syncStatus: 'sincronizada', syncError: null,
      trelloCardId: card.id, trelloCardUrl: card.url ?? null, trelloListId: card.listId ?? null,
      trelloSyncedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(tasks.id, id), stakeFilter(tasks.stakeId, scope))).returning()
    return fila ? convertir(fila) : null
  }
  async marcarFallida(id: string, error: string, scope: StakeScope) {
    const [fila] = await this.db.update(tasks).set({ syncStatus: 'fallida', syncError: error,
      trelloSyncedAt: null, updatedAt: new Date() })
      .where(and(eq(tasks.id, id), stakeFilter(tasks.stakeId, scope))).returning()
    return fila ? convertir(fila) : null
  }
}
