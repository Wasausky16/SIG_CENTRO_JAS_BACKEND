import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, desc, eq, exists, gte, isNull, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { agreements, assistantRuns, leaderAssignments, leadershipPositions, meetings, people, users } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { AsistenteRepository, type NuevaEjecucion, type RevisionEjecucion, type TipoEjecucion } from '../application/ports/asistente.repository'
import type { Integrante } from '../domain/asistente'

const MAX_ACUERDOS_SEGUIMIENTO = 500

@Injectable()
export class AsistenteDrizzleRepository extends AsistenteRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async reunionVisible(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ id: meetings.id, titulo: meetings.title, iniciaEn: meetings.startsAt,
      proximaEl: meetings.nextMeetingOn, estacaId: meetings.stakeId }).from(meetings)
      .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ?? null
  }

  // Mismo criterio que valida a los integrantes de una reunión: personas activas con un cargo activo de Centro.
  async integrantes(estacaId: string | null): Promise<Integrante[]> {
    const enPresidencia = exists(this.db.select({ id: leaderAssignments.id }).from(leaderAssignments)
      .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
      .where(and(eq(leaderAssignments.personId, people.id), eq(leaderAssignments.isActive, true),
        eq(leadershipPositions.scope, 'centro'), eq(leadershipPositions.isActive, true))))
    const filas = await this.db.select({ id: people.id, nombre: people.fullName }).from(people)
      .where(and(eq(people.isActive, true), isNull(people.anonymizedAt), enPresidencia,
        estacaId ? eq(people.stakeId, estacaId) : undefined))
      .orderBy(asc(people.fullName), asc(people.id))
    return filas
  }

  async contarEjecuciones(usuarioId: string, desde: Date, tipo: TipoEjecucion) {
    const [fila] = await this.db.select({ total: count() }).from(assistantRuns)
      .where(and(eq(assistantRuns.userId, usuarioId), eq(assistantRuns.kind, tipo), gte(assistantRuns.createdAt, desde)))
    return fila.total
  }

  async gastoEstimadoUsd(desde: Date) {
    const [fila] = await this.db.select({ total: sql<string>`coalesce(sum(${assistantRuns.estimatedCostUsd}), 0)` })
      .from(assistantRuns).where(gte(assistantRuns.createdAt, desde))
    return Number(fila.total)
  }

  async registrarEjecucion(d: NuevaEjecucion) {
    const [fila] = await this.db.insert(assistantRuns).values({ userId: d.usuarioId, kind: d.tipo, meetingId: d.reunionId,
      model: d.modelo, status: d.estado, inputTokens: d.tokensEntrada, outputTokens: d.tokensSalida,
      cacheReadTokens: d.tokensCacheLectura, cacheWriteTokens: d.tokensCacheEscritura,
      estimatedCostUsd: d.costoUsd.toFixed(6), durationMs: d.duracionMs, proposedCount: d.acuerdosPropuestos })
      .returning({ id: assistantRuns.id })
    return fila.id
  }

  async registrarRevision(id: string, usuarioId: string, r: RevisionEjecucion) {
    const filas = await this.db.update(assistantRuns).set({ acceptedCount: r.aceptados, editedCount: r.editados,
      discardedCount: r.descartados, reviewedAt: new Date() })
      .where(and(eq(assistantRuns.id, id), eq(assistantRuns.userId, usuarioId))).returning({ id: assistantRuns.id })
    return filas.length > 0
  }

  async acuerdosParaSeguimiento(scope: StakeScope, desde: Date) {
    const filas = await this.db.select({ acuerdoId: agreements.id, reunionId: meetings.id, reunionTitulo: meetings.title,
      reunionFecha: meetings.startsAt, texto: agreements.text, responsableId: agreements.responsiblePersonId,
      responsableNombre: people.fullName, plazo: agreements.deadline, estado: agreements.status,
      reportadoEn: agreements.reportedAt, notaReporte: agreements.reportNote })
      .from(agreements).innerJoin(meetings, eq(agreements.meetingId, meetings.id))
      .leftJoin(people, eq(agreements.responsiblePersonId, people.id))
      .where(and(gte(meetings.startsAt, desde), stakeFilter(meetings.stakeId, scope, { includeCenter: true })))
      .orderBy(desc(meetings.startsAt), asc(agreements.createdAt), asc(agreements.id)).limit(MAX_ACUERDOS_SEGUIMIENTO)
    return filas
  }

  async personaDeUsuario(usuarioId: string) {
    const [fila] = await this.db.select({ personaId: users.personId }).from(users).where(eq(users.id, usuarioId)).limit(1)
    return fila?.personaId ?? null
  }
}
