import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, gte, inArray, isNull, lte, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import {
  activities, activityAssignments, activityChecklistItems, catalogItems, financialTransactions,
  people, stakes
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import type { Actividad, EstadoActividad } from '../domain/actividad'
import { ActividadRepository, PersonasVisibles, type DatosActividad, type FiltroActividades } from '../application/ports/actividad.repository'

// Drizzle omite el prefijo de tabla en columnas dentro de un select de una sola tabla: "id" resolvería a
// financial_transactions.id dentro de la subconsulta. Se califica a mano para correlacionar con la actividad.
const gasto = sql<string>`coalesce((select sum(${financialTransactions.amount})
  from ${financialTransactions} where ${financialTransactions.activityId} = "activities"."id"
  and ${financialTransactions.type} = 'Egreso'), 0)::numeric(12,2)`
const seleccion = { actividad: activities, gastado: gasto }
type Fila = typeof activities.$inferSelect
const convertir = (fila: Fila, gastado: string): Actividad => ({
  id: fila.id, codigo: fila.code, titulo: fila.title, descripcion: fila.description,
  tipoId: fila.typeId, estacaId: fila.stakeId, inicio: fila.startDate, fin: fila.endDate,
  lugar: fila.location, estado: fila.status, coordinadorUsuarioId: fila.coordinatorUserId,
  presupuestoEstimado: fila.budgetEstimated, beneficiariosObjetivo: fila.targetBeneficiaries,
  objetivos: fila.objectives, creadoEn: fila.createdAt, actualizadoEn: fila.updatedAt, gastado
})
const valores = (datos: Partial<DatosActividad>) => ({
  ...(datos.titulo !== undefined && { title: datos.titulo }),
  ...(datos.descripcion !== undefined && { description: datos.descripcion }),
  ...(datos.tipoId !== undefined && { typeId: datos.tipoId }),
  ...(datos.estacaId !== undefined && { stakeId: datos.estacaId }),
  ...(datos.inicio !== undefined && { startDate: datos.inicio }),
  ...(datos.fin !== undefined && { endDate: datos.fin }),
  ...(datos.lugar !== undefined && { location: datos.lugar }),
  ...(datos.coordinadorUsuarioId !== undefined && { coordinatorUserId: datos.coordinadorUsuarioId }),
  ...(datos.presupuestoEstimado !== undefined && { budgetEstimated: datos.presupuestoEstimado }),
  ...(datos.beneficiariosObjetivo !== undefined && { targetBeneficiaries: datos.beneficiariosObjetivo }),
  ...(datos.objetivos !== undefined && { objectives: datos.objetivos })
})

@Injectable()
export class ActividadDrizzleRepository extends ActividadRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(f: FiltroActividades, scope: StakeScope) {
    const where = and(stakeFilter(activities.stakeId, scope, { includeCenter: true }),
      f.estacaId ? eq(activities.stakeId, f.estacaId) : undefined,
      f.estado ? eq(activities.status, f.estado) : undefined,
      f.desde ? gte(activities.startDate, f.desde) : undefined,
      f.hasta ? lte(activities.startDate, f.hasta) : undefined)
    const [filas, [conteo]] = await Promise.all([
      this.db.select(seleccion).from(activities).where(where)
        .orderBy(asc(activities.startDate), asc(activities.id)).limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(activities).where(where)
    ])
    return { items: filas.map((f) => convertir(f.actividad, f.gastado)), total: conteo.total }
  }

  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select(seleccion).from(activities)
      .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? convertir(fila.actividad, fila.gastado) : null
  }

  async crear(datos: DatosActividad, actorId: string) {
    const year = new Date().getUTCFullYear()
    for (let intento = 0; intento < 2; intento++) {
      try {
        const id = await this.db.transaction(async (tx) => {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`activities-${year}`}))`)
          const [siguiente] = await tx.select({ numero: sql<number>`coalesce(max(
            substring(${activities.code} from 10)::integer), 0)` }).from(activities)
            .where(sql`${activities.code} like ${`ACT-${year}-%`}`)
          const codigo = `ACT-${year}-${String(Number(siguiente.numero) + 1).padStart(3, '0')}`
          const [creada] = await tx.insert(activities).values({ ...valores(datos), title: datos.titulo,
            code: codigo, createdBy: actorId }).returning({ id: activities.id })
          return creada.id
        })
        const actividad = await this.buscar(id, { kind: 'all' })
        if (!actividad) throw new Error('No se pudo recuperar la actividad creada')
        return actividad
      } catch (error) {
        if (intento === 0 && (error as { code?: string }).code === '23505') continue
        throw error
      }
    }
    throw new Error('No se pudo generar un código único')
  }

  async editar(id: string, datos: Partial<DatosActividad>, scope: StakeScope) {
    const [fila] = await this.db.update(activities).set({ ...valores(datos), updatedAt: new Date() })
      .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope)))
      .returning({ id: activities.id })
    return fila ? this.buscar(fila.id, scope) : null
  }

  async cambiarEstado(id: string, actual: EstadoActividad, siguiente: EstadoActividad, scope: StakeScope) {
    const [fila] = await this.db.update(activities).set({ status: siguiente, updatedAt: new Date() })
      .where(and(eq(activities.id, id), eq(activities.status, actual),
        stakeFilter(activities.stakeId, scope))).returning({ id: activities.id })
    return fila ? this.buscar(fila.id, scope) : null
  }

  async eliminar(id: string, scope: StakeScope) {
    const [fila] = await this.db.delete(activities).where(and(eq(activities.id, id),
      eq(activities.status, 'Planificada'), stakeFilter(activities.stakeId, scope)))
      .returning({ id: activities.id })
    return Boolean(fila)
  }

  async asignaciones(id: string) {
    const filas = await this.db.select().from(activityAssignments)
      .where(eq(activityAssignments.activityId, id)).orderBy(asc(activityAssignments.personId))
    return filas.map((f) => ({ personaId: f.personId, rol: f.roleLabel }))
  }

  async reemplazarAsignaciones(id: string, datos: { personaId: string; rol: string | null }[], scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [actividad] = await tx.select({ id: activities.id }).from(activities)
        .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope)))
        .for('update').limit(1)
      if (!actividad) return false
      await tx.delete(activityAssignments).where(eq(activityAssignments.activityId, id))
      if (datos.length) await tx.insert(activityAssignments).values(datos.map((d) => ({
        activityId: id, personId: d.personaId, roleLabel: d.rol
      })))
      return true
    })
  }

  async checklist(id: string) {
    const filas = await this.db.select().from(activityChecklistItems)
      .where(eq(activityChecklistItems.activityId, id))
      .orderBy(asc(activityChecklistItems.position), asc(activityChecklistItems.id))
    return filas.map((f) => ({ id: f.id, etiqueta: f.label, completado: f.isDone, posicion: f.position }))
  }

  async reemplazarChecklist(id: string, datos: { etiqueta: string; completado: boolean; posicion: number }[],
    scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [actividad] = await tx.select({ id: activities.id }).from(activities)
        .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope)))
        .for('update').limit(1)
      if (!actividad) return false
      await tx.delete(activityChecklistItems).where(eq(activityChecklistItems.activityId, id))
      if (datos.length) await tx.insert(activityChecklistItems).values(datos.map((d) => ({
        activityId: id, label: d.etiqueta, isDone: d.completado, position: d.posicion
      })))
      return true
    })
  }

  async tipoValido(id: string) {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems)
      .where(and(eq(catalogItems.id, id), eq(catalogItems.kind, 'activity_type'), eq(catalogItems.isActive, true)))
    return Boolean(fila)
  }
  async estacaValida(id: string) {
    const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
      .where(and(eq(stakes.id, id), eq(stakes.isActive, true)))
    return Boolean(fila)
  }
}

@Injectable()
export class PersonasVisiblesDrizzle extends PersonasVisibles {
  constructor(@Inject(DB) private readonly db: Database) { super() }
  async existen(ids: string[], scope: StakeScope) {
    if (ids.length === 0) return true
    const [fila] = await this.db.select({ total: count() }).from(people)
      .where(and(inArray(people.id, ids), eq(people.isActive, true), isNull(people.anonymizedAt),
        stakeFilter(people.stakeId, scope)))
    return fila.total === new Set(ids).size
  }
}
