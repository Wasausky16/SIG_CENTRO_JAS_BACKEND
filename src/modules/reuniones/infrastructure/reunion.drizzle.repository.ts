import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, exists, gte, inArray, isNull, lte } from 'drizzle-orm'
import { contieneTexto } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import {
  agreements, catalogItems, leaderAssignments, leadershipPositions, meetingAttendees, meetings, people, stakes, tasks, users
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { ReunionRepository, type DatosAcuerdo, type DatosReunion,
  type FiltroReuniones } from '../application/ports/reunion.repository'
import type { Acuerdo, Reunion } from '../domain/reunion'

type FilaReunion = typeof meetings.$inferSelect
type FilaAcuerdo = typeof agreements.$inferSelect
const reunion = (f: FilaReunion): Reunion => ({ id: f.id, titulo: f.title,
  iniciaEn: f.startsAt, tipoId: f.typeId, estacaId: f.stakeId,
  lugar: f.location, liderId: f.leaderPersonId, resumen: f.summary,
  proximaEl: f.nextMeetingOn, creadoEn: f.createdAt, actualizadoEn: f.updatedAt })
const acuerdo = (f: FilaAcuerdo): Acuerdo => ({ id: f.id, reunionId: f.meetingId,
  texto: f.text, responsableId: f.responsiblePersonId, plazo: f.deadline,
  estado: f.status, tareaId: f.taskId, reportadoEn: f.reportedAt, notaReporte: f.reportNote, verificadoEn: f.verifiedAt,
  creadoEn: f.createdAt, actualizadoEn: f.updatedAt })
const valoresReunion = (d: Partial<DatosReunion>) => ({
  ...(d.titulo !== undefined && { title: d.titulo }),
  ...(d.iniciaEn !== undefined && { startsAt: d.iniciaEn }),
  ...(d.tipoId !== undefined && { typeId: d.tipoId }),
  ...(d.estacaId !== undefined && { stakeId: d.estacaId }),
  ...(d.lugar !== undefined && { location: d.lugar }),
  ...(d.liderId !== undefined && { leaderPersonId: d.liderId }),
  ...(d.resumen !== undefined && { summary: d.resumen }),
  ...(d.proximaEl !== undefined && { nextMeetingOn: d.proximaEl })
})
const valoresAcuerdo = (d: Partial<DatosAcuerdo>) => ({
  ...(d.texto !== undefined && { text: d.texto }),
  ...(d.responsableId !== undefined && { responsiblePersonId: d.responsableId }),
  ...(d.plazo !== undefined && { deadline: d.plazo }),
  ...(d.estado !== undefined && { status: d.estado })
})

@Injectable()
export class ReunionDrizzleRepository extends ReunionRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }
  async listar(f: FiltroReuniones, scope: StakeScope) {
    const where = and(stakeFilter(meetings.stakeId, scope, { includeCenter: true }),
      f.estacaId ? eq(meetings.stakeId, f.estacaId) : undefined,
      f.desde ? gte(meetings.startsAt, f.desde) : undefined,
      f.hasta ? lte(meetings.startsAt, f.hasta) : undefined,
      f.tipoId ? eq(meetings.typeId, f.tipoId) : undefined,
      f.q ? contieneTexto(meetings.title, f.q) : undefined)
    const [filas, [total]] = await Promise.all([
      this.db.select().from(meetings).where(where).orderBy(asc(meetings.startsAt), asc(meetings.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(meetings).where(where)
    ])
    return { items: filas.map(reunion), total: total.total }
  }
  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select().from(meetings)
      .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? reunion(fila) : null
  }
  async crear(d: DatosReunion, actorId: string) {
    const [fila] = await this.db.insert(meetings).values({ ...valoresReunion(d),
      title: d.titulo, startsAt: d.iniciaEn, createdBy: actorId }).returning()
    return reunion(fila)
  }
  async editar(id: string, d: Partial<DatosReunion>, scope: StakeScope) {
    const [fila] = await this.db.update(meetings).set({ ...valoresReunion(d), updatedAt: new Date() })
      .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope))).returning()
    return fila ? reunion(fila) : null
  }
  async eliminar(id: string, scope: StakeScope) {
    const [fila] = await this.db.delete(meetings)
      .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope)))
      .returning({ id: meetings.id })
    return Boolean(fila)
  }
  async asistentes(id: string) {
    const filas = await this.db.select({ id: meetingAttendees.personId }).from(meetingAttendees)
      .where(eq(meetingAttendees.meetingId, id)).orderBy(asc(meetingAttendees.personId))
    return filas.map((f) => f.id)
  }
  async asistentesDe(ids: string[]) {
    const mapa = new Map<string, string[]>(ids.map((id) => [id, []]))
    if (!ids.length) return mapa
    const filas = await this.db.select({ reunion: meetingAttendees.meetingId, persona: meetingAttendees.personId })
      .from(meetingAttendees).where(inArray(meetingAttendees.meetingId, ids))
      .orderBy(asc(meetingAttendees.personId))
    for (const f of filas) mapa.get(f.reunion)?.push(f.persona)
    return mapa
  }
  async acuerdosDe(ids: string[]) {
    const mapa = new Map<string, Acuerdo[]>(ids.map((id) => [id, []]))
    if (!ids.length) return mapa
    const filas = await this.db.select().from(agreements).where(inArray(agreements.meetingId, ids))
      .orderBy(asc(agreements.createdAt), asc(agreements.id))
    for (const f of filas) mapa.get(f.meetingId)?.push(acuerdo(f))
    return mapa
  }
  async reemplazarAsistentes(id: string, personas: string[], scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [fila] = await tx.select({ id: meetings.id }).from(meetings)
        .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope))).for('update').limit(1)
      if (!fila) return false
      await tx.delete(meetingAttendees).where(eq(meetingAttendees.meetingId, id))
      if (personas.length) await tx.insert(meetingAttendees).values(personas.map((personId) => ({
        meetingId: id, personId
      })))
      return true
    })
  }
  async acuerdos(id: string, scope: StakeScope) {
    const filas = await this.db.select({ a: agreements }).from(agreements)
      .innerJoin(meetings, eq(agreements.meetingId, meetings.id))
      .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope, { includeCenter: true })))
      .orderBy(asc(agreements.createdAt), asc(agreements.id))
    return filas.map((f) => acuerdo(f.a))
  }
  async buscarAcuerdo(id: string, acuerdoId: string, scope: StakeScope) {
    const [fila] = await this.db.select({ a: agreements }).from(agreements)
      .innerJoin(meetings, eq(agreements.meetingId, meetings.id))
      .where(and(eq(meetings.id, id), eq(agreements.id, acuerdoId),
        stakeFilter(meetings.stakeId, scope, { includeCenter: true }))).limit(1)
    return fila ? acuerdo(fila.a) : null
  }
  async crearAcuerdo(id: string, d: DatosAcuerdo, scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [fila] = await tx.select({ id: meetings.id }).from(meetings)
        .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope))).for('update').limit(1)
      if (!fila) return null
      const [creado] = await tx.insert(agreements).values({ ...valoresAcuerdo(d),
        meetingId: id, text: d.texto, responsiblePersonId: d.responsableId }).returning()
      return acuerdo(creado)
    })
  }
  async editarAcuerdo(id: string, acuerdoId: string, d: Partial<DatosAcuerdo>, scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [fila] = await tx.select({ id: meetings.id }).from(meetings)
        .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope))).for('update').limit(1)
      if (!fila) return null
      const [editado] = await tx.update(agreements).set({ ...valoresAcuerdo(d), updatedAt: new Date() })
        .where(and(eq(agreements.id, acuerdoId), eq(agreements.meetingId, id))).returning()
      return editado ? acuerdo(editado) : null
    })
  }
  async personaDeUsuario(usuarioId: string) {
    const [fila] = await this.db.select({ personaId: users.personId }).from(users).where(eq(users.id, usuarioId)).limit(1)
    return fila?.personaId ?? null
  }
  async reportarAcuerdo(id: string, acuerdoId: string, usuarioId: string, nota: string | null, ahora: Date) {
    const [fila] = await this.db.update(agreements).set({ status: 'Reportado', reportedAt: ahora, reportedBy: usuarioId,
      reportNote: nota, verifiedAt: null, verifiedBy: null, updatedAt: ahora })
      .where(and(eq(agreements.id, acuerdoId), eq(agreements.meetingId, id), inArray(agreements.status, ['Pendiente', 'En Progreso'])))
      .returning()
    return fila ? acuerdo(fila) : null
  }
  async verificarAcuerdo(id: string, acuerdoId: string, usuarioId: string, ahora: Date) {
    const [fila] = await this.db.update(agreements).set({ status: 'Cumplido', verifiedAt: ahora, verifiedBy: usuarioId, updatedAt: ahora })
      .where(and(eq(agreements.id, acuerdoId), eq(agreements.meetingId, id), eq(agreements.status, 'Reportado'))).returning()
    return fila ? acuerdo(fila) : null
  }
  async rechazarReporte(id: string, acuerdoId: string) {
    const [fila] = await this.db.update(agreements).set({ status: 'En Progreso', updatedAt: new Date() })
      .where(and(eq(agreements.id, acuerdoId), eq(agreements.meetingId, id), eq(agreements.status, 'Reportado'))).returning()
    return fila ? acuerdo(fila) : null
  }
  async crearTareaDeAcuerdo(id: string, acuerdoId: string, actorId: string, scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [r] = await tx.select({ stakeId: meetings.stakeId }).from(meetings)
        .where(and(eq(meetings.id, id), stakeFilter(meetings.stakeId, scope))).for('update').limit(1)
      if (!r) return null
      const [a] = await tx.select().from(agreements)
        .where(and(eq(agreements.id, acuerdoId), eq(agreements.meetingId, id))).for('update').limit(1)
      if (!a) return null
      if (a.taskId) return 'vinculado' as const
      const [t] = await tx.insert(tasks).values({ title: a.text,
        assigneePersonId: a.responsiblePersonId, dueDate: a.deadline,
        stakeId: r.stakeId, createdBy: actorId }).returning({ id: tasks.id })
      await tx.update(agreements).set({ taskId: t.id, updatedAt: new Date() })
        .where(eq(agreements.id, acuerdoId))
      return { tareaId: t.id }
    })
  }
  async integrantesValidos(ids: string[], estacaId: string | null) {
    if (!ids.length) return true
    const enPresidencia = exists(this.db.select({ id: leaderAssignments.id }).from(leaderAssignments)
      .innerJoin(leadershipPositions, eq(leaderAssignments.positionId, leadershipPositions.id))
      .where(and(eq(leaderAssignments.personId, people.id), eq(leaderAssignments.isActive, true),
        eq(leadershipPositions.scope, 'centro'), eq(leadershipPositions.isActive, true))))
    const [fila] = await this.db.select({ total: count() }).from(people)
      .where(and(inArray(people.id, ids), eq(people.isActive, true), isNull(people.anonymizedAt),
        enPresidencia, estacaId ? eq(people.stakeId, estacaId) : undefined))
    return fila.total === new Set(ids).size
  }
  async tipoValido(id: string) {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems)
      .where(and(eq(catalogItems.id, id), eq(catalogItems.kind, 'meeting_type'),
        eq(catalogItems.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async estacaValida(id: string) {
    const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
      .where(and(eq(stakes.id, id), eq(stakes.isActive, true))).limit(1)
    return Boolean(fila)
  }
}
