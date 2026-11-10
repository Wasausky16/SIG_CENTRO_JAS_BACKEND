import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, desc, eq, getTableColumns, inArray, or, sql } from 'drizzle-orm'
import { contieneTexto } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import { activities, budgetRequestItems, budgetRequests, stakes } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { SolicitudPresupuestoRepository, type CambioEstado, type DatosSolicitud,
  type FiltroSolicitudes } from '../application/ports/solicitud-presupuesto.repository'
import type { EstadoSolicitud, ItemSolicitud, SolicitudPresupuesto } from '../domain/solicitud-presupuesto'

type Fila = typeof budgetRequests.$inferSelect & { total: string }

// El total es la suma de los ítems: se calcula en SQL, nunca se guarda. Los nombres van calificados a mano
// porque Drizzle omite el prefijo de tabla dentro de la subconsulta y `id` apuntaría a la tabla de ítems.
const total = sql<string>`(select coalesce(sum(i.amount), 0)::numeric(14,2)
  from budget_request_items i where i.request_id = budget_requests.id)`

const convertir = (f: Fila, items: ItemSolicitud[]): SolicitudPresupuesto => ({
  id: f.id, codigo: f.code, estacaId: f.stakeId, actividadId: f.activityId,
  depositoAFavorDe: f.depositTo, cargo: f.depositorRole, organizadoPor: f.organizedBy,
  fechaActividad: f.activityDate, proposito: f.purpose, lugar: f.place, participan: f.participants,
  cantidadParticipantes: f.participantsCount, items, total: f.total,
  liderOrganizacion: f.leaderName, presidencia: f.presidencyName,
  responsableComprobantes: f.receiptsManagerName, estado: f.status,
  numeroComprobante: f.receiptNumber, fechaDesembolso: f.disbursedOn, fechaReporte: f.reportedOn,
  notasAuditoria: f.auditNotes, creadoEn: f.createdAt, actualizadoEn: f.updatedAt
})

const valores = (d: DatosSolicitud) => ({
  stakeId: d.estacaId, activityId: d.actividadId, depositTo: d.depositoAFavorDe, depositorRole: d.cargo,
  organizedBy: d.organizadoPor, activityDate: d.fechaActividad, purpose: d.proposito, place: d.lugar,
  participants: d.participan, participantsCount: d.cantidadParticipantes, leaderName: d.liderOrganizacion,
  presidencyName: d.presidencia, receiptsManagerName: d.responsableComprobantes
})

@Injectable()
export class SolicitudPresupuestoDrizzleRepository extends SolicitudPresupuestoRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  private async conItems(filas: Fila[]) {
    if (filas.length === 0) return []
    const items = await this.db.select().from(budgetRequestItems)
      .where(inArray(budgetRequestItems.requestId, filas.map((f) => f.id)))
      .orderBy(asc(budgetRequestItems.position))
    return filas.map((f) => convertir(f, items.filter((i) => i.requestId === f.id)
      .map((i) => ({ id: i.id, descripcion: i.description, monto: i.amount }))))
  }

  private soloLectura(id: string, scope: StakeScope) {
    return and(eq(budgetRequests.id, id), stakeFilter(budgetRequests.stakeId, scope, { includeCenter: true }))
  }

  // Escribir en una solicitud del Centro (sin Estaca) lo decide el rol; el alcance 'stake' solo toca la suya.
  private escritura(id: string, scope: StakeScope) {
    return and(eq(budgetRequests.id, id), stakeFilter(budgetRequests.stakeId, scope))
  }

  async listar(f: FiltroSolicitudes, scope: StakeScope) {
    const where = and(stakeFilter(budgetRequests.stakeId, scope, { includeCenter: true }),
      f.estacaId ? eq(budgetRequests.stakeId, f.estacaId) : undefined,
      f.estado ? eq(budgetRequests.status, f.estado) : undefined,
      f.q ? or(contieneTexto(budgetRequests.code, f.q), contieneTexto(budgetRequests.purpose, f.q),
        contieneTexto(budgetRequests.depositTo, f.q)) : undefined)
    const [filas, [conteo]] = await Promise.all([
      this.db.select({ ...getTableColumns(budgetRequests), total }).from(budgetRequests).where(where)
        .orderBy(desc(budgetRequests.createdAt), desc(budgetRequests.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(budgetRequests).where(where)
    ])
    return { items: await this.conItems(filas as Fila[]), total: conteo.total }
  }

  async buscar(id: string, scope: StakeScope) {
    const filas = await this.db.select({ ...getTableColumns(budgetRequests), total }).from(budgetRequests)
      .where(this.soloLectura(id, scope)).limit(1)
    return (await this.conItems(filas as Fila[]))[0] ?? null
  }

  async crear(datos: DatosSolicitud, actorId: string) {
    const id = await this.db.transaction(async (tx) => {
      const [{ n }] = await tx.execute<{ n: number }>(sql`select nextval('budget_request_seq')::integer as n`)
      const codigo = `SOL-${new Date().getUTCFullYear()}-${String(n).padStart(4, '0')}`
      const [fila] = await tx.insert(budgetRequests).values({ ...valores(datos), code: codigo, requestedBy: actorId })
        .returning({ id: budgetRequests.id })
      await tx.insert(budgetRequestItems).values(datos.items.map((i, position) => ({
        requestId: fila.id, description: i.descripcion, amount: i.monto, position })))
      return fila.id
    })
    return (await this.buscar(id, { kind: 'all' }))!
  }

  async editar(id: string, datos: DatosSolicitud, scope: StakeScope) {
    const editada = await this.db.transaction(async (tx) => {
      const [fila] = await tx.update(budgetRequests).set({ ...valores(datos), updatedAt: new Date() })
        .where(and(this.escritura(id, scope), eq(budgetRequests.status, 'Solicitado')))
        .returning({ id: budgetRequests.id })
      if (!fila) return false
      await tx.delete(budgetRequestItems).where(eq(budgetRequestItems.requestId, id))
      await tx.insert(budgetRequestItems).values(datos.items.map((i, position) => ({
        requestId: id, description: i.descripcion, amount: i.monto, position })))
      return true
    })
    return editada ? this.buscar(id, scope) : null
  }

  async avanzar(id: string, desde: EstadoSolicitud, cambio: CambioEstado, scope: StakeScope) {
    const [fila] = await this.db.update(budgetRequests).set({
      status: cambio.estado, updatedAt: new Date(),
      ...(cambio.estado === 'Desembolsado' && { disbursedOn: cambio.fecha }),
      ...(cambio.estado === 'Reportado' && { reportedOn: cambio.fecha,
        receiptNumber: cambio.numeroComprobante ?? null, auditNotes: cambio.notasAuditoria ?? null })
    }).where(and(this.escritura(id, scope), eq(budgetRequests.status, desde)))
      .returning({ id: budgetRequests.id })
    return fila ? this.buscar(id, scope) : null
  }

  async editarRendicion(id: string, rendicion: { numeroComprobante: string | null; notasAuditoria: string | null },
    scope: StakeScope) {
    const [fila] = await this.db.update(budgetRequests).set({ receiptNumber: rendicion.numeroComprobante,
      auditNotes: rendicion.notasAuditoria, updatedAt: new Date() })
      .where(and(this.escritura(id, scope), eq(budgetRequests.status, 'Reportado')))
      .returning({ id: budgetRequests.id })
    return fila ? this.buscar(id, scope) : null
  }

  async eliminar(id: string, scope: StakeScope) {
    const [fila] = await this.db.delete(budgetRequests)
      .where(and(this.escritura(id, scope), eq(budgetRequests.status, 'Solicitado')))
      .returning({ id: budgetRequests.id })
    return Boolean(fila)
  }

  async referenciasValidas(datos: Pick<DatosSolicitud, 'actividadId'>, estacaId: string | null) {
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
}
