import { Inject, Injectable } from '@nestjs/common'
import { and, count, desc, eq, gte, lte, sql } from 'drizzle-orm'
import { contieneTexto } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import { activities, attendance, catalogItems, financialTransactions, stakes } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { TransaccionRepository, type DatosTransaccion, type FiltroTransacciones } from '../application/ports/transaccion.repository'
import type { Transaccion } from '../domain/transaccion'

type Fila = typeof financialTransactions.$inferSelect
const convertir = (f: Fila): Transaccion => ({
  id: f.id, tipo: f.type, categoriaId: f.categoryId, importe: f.amount,
  fecha: f.occurredOn, descripcion: f.description, actividadId: f.activityId,
  estacaId: f.stakeId, metodoPago: f.paymentMethod, comprobante: f.receiptNumber,
  creadoEn: f.createdAt, actualizadoEn: f.updatedAt
})
const valores = (d: Partial<DatosTransaccion>) => ({
  ...(d.tipo !== undefined && { type: d.tipo }),
  ...(d.categoriaId !== undefined && { categoryId: d.categoriaId }),
  ...(d.importe !== undefined && { amount: d.importe }),
  ...(d.fecha !== undefined && { occurredOn: d.fecha }),
  ...(d.descripcion !== undefined && { description: d.descripcion }),
  ...(d.actividadId !== undefined && { activityId: d.actividadId }),
  ...(d.estacaId !== undefined && { stakeId: d.estacaId }),
  ...(d.metodoPago !== undefined && { paymentMethod: d.metodoPago }),
  ...(d.comprobante !== undefined && { receiptNumber: d.comprobante })
})

@Injectable()
export class TransaccionDrizzleRepository extends TransaccionRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  private condicion(f: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope) {
    return and(stakeFilter(financialTransactions.stakeId, scope, { includeCenter: true }),
      f.estacaId ? eq(financialTransactions.stakeId, f.estacaId) : undefined,
      f.tipo ? eq(financialTransactions.type, f.tipo) : undefined,
      f.desde ? gte(financialTransactions.occurredOn, f.desde) : undefined,
      f.hasta ? lte(financialTransactions.occurredOn, f.hasta) : undefined,
      f.categoriaId ? eq(financialTransactions.categoryId, f.categoriaId) : undefined,
      f.actividadId ? eq(financialTransactions.activityId, f.actividadId) : undefined,
      f.q ? contieneTexto(financialTransactions.description, f.q) : undefined)
  }

  async listar(f: FiltroTransacciones, scope: StakeScope) {
    const where = this.condicion(f, scope)
    const [filas, [conteo]] = await Promise.all([
      this.db.select().from(financialTransactions).where(where)
        .orderBy(desc(financialTransactions.occurredOn), desc(financialTransactions.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(financialTransactions).where(where)
    ])
    return { items: filas.map(convertir), total: conteo.total }
  }

  async exportar(f: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope) {
    const filas = await this.db.select().from(financialTransactions).where(this.condicion(f, scope))
      .orderBy(desc(financialTransactions.occurredOn), desc(financialTransactions.id))
    return filas.map(convertir)
  }

  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select().from(financialTransactions)
      .where(and(eq(financialTransactions.id, id),
        stakeFilter(financialTransactions.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? convertir(fila) : null
  }

  async crear(datos: DatosTransaccion, actorId: string) {
    const [fila] = await this.db.insert(financialTransactions).values({
      ...valores(datos), type: datos.tipo, amount: datos.importe, occurredOn: datos.fecha,
      description: datos.descripcion, paymentMethod: datos.metodoPago, recordedBy: actorId
    }).returning()
    return convertir(fila)
  }

  async editar(id: string, datos: Partial<DatosTransaccion>, scope: StakeScope) {
    const [fila] = await this.db.update(financialTransactions).set({ ...valores(datos), updatedAt: new Date() })
      .where(and(eq(financialTransactions.id, id), stakeFilter(financialTransactions.stakeId, scope)))
      .returning()
    return fila ? convertir(fila) : null
  }

  async eliminar(id: string, scope: StakeScope) {
    const [fila] = await this.db.delete(financialTransactions)
      .where(and(eq(financialTransactions.id, id), stakeFilter(financialTransactions.stakeId, scope)))
      .returning({ id: financialTransactions.id })
    return Boolean(fila)
  }

  async referenciasValidas(datos: Partial<DatosTransaccion>, estacaId: string | null) {
    if (datos.categoriaId) {
      const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems).where(and(
        eq(catalogItems.id, datos.categoriaId), eq(catalogItems.kind, 'finance_category'),
        eq(catalogItems.isActive, true)))
      if (!fila) return false
    }
    if (estacaId) {
      const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
        .where(and(eq(stakes.id, estacaId), eq(stakes.isActive, true)))
      if (!fila) return false
    }
    if (datos.actividadId) {
      const [fila] = await this.db.select({ stakeId: activities.stakeId }).from(activities)
        .where(eq(activities.id, datos.actividadId))
      if (!fila || fila.stakeId !== estacaId) return false
    }
    return true
  }

  async resumen(f: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope) {
    const where = this.condicion(f, scope)
    const ingresos = sql<string>`coalesce(sum(${financialTransactions.amount}) filter
      (where ${financialTransactions.type} = 'Ingreso'), 0)::numeric(14,2)`
    const egresos = sql<string>`coalesce(sum(${financialTransactions.amount}) filter
      (where ${financialTransactions.type} = 'Egreso'), 0)::numeric(14,2)`
    const actividadesConGasto = this.db.selectDistinct({ id: financialTransactions.activityId })
      .from(financialTransactions).where(and(where, eq(financialTransactions.type, 'Egreso')))
    const asistentes = sql<number>`(select count(distinct ${attendance.id})::integer from ${attendance}
      where ${attendance.activityId} in (${actividadesConGasto})
      and ${attendance.status} in ('Presente', 'Tarde'))`
    const [fila] = await this.db.select({ ingresos, egresos,
      balance: sql<string>`(${ingresos} - ${egresos})::numeric(14,2)`, asistentes,
      costoPorAsistente: sql<string | null>`case when ${asistentes} = 0 then null
        else round(coalesce(sum(${financialTransactions.amount}) filter (where
          ${financialTransactions.type} = 'Egreso' and ${financialTransactions.activityId} is not null), 0)
          / ${asistentes}, 2)::numeric(14,2) end`
    }).from(financialTransactions).where(where)
    return fila
  }
}
