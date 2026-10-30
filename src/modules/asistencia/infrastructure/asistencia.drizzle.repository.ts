import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import {
  activities, attendance, attendanceReports, participantProfiles, people, stakes, users, wards
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { PersonaInvalida, PersonaNoParticipante, type DesgloseBarrio, type RegistroAsistencia,
  type ReporteAsistencia, type TipoListado } from '../domain/asistencia'
import { AsistenciaRepository } from '../application/ports/asistencia.repository'

type ReportRow = typeof attendanceReports.$inferSelect
const mapReporte = (fila: ReportRow): ReporteAsistencia => ({
  id: fila.id, actividadId: fila.activityId, fecha: fila.sessionDate,
  esperados: fila.totalExpected, presentes: fila.totalPresent, confirmados: fila.totalConfirmed,
  porcentaje: fila.attendancePercentage, porBarrio: fila.wardBreakdown as DesgloseBarrio[],
  notas: fila.notes, generadoEn: fila.createdAt
})
const presente = sql`case when ${attendance.status} in ('Presente', 'Tarde') then 1 else 0 end`
const porcentaje = sql<string>`coalesce(round(100.0 * sum(${presente}) /
  nullif(count(*), 0), 2), 0)::numeric(5,2)`

@Injectable()
export class AsistenciaDrizzleRepository extends AsistenciaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async actividad(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ estacaId: activities.stakeId }).from(activities)
      .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope, { includeCenter: true })))
      .limit(1)
    return fila ?? null
  }

  async personaVisible(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ id: people.id }).from(people)
      .where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return Boolean(fila)
  }

  async personaDeUsuario(usuarioId: string) {
    const [fila] = await this.db.select({ personaId: users.personId }).from(users)
      .where(eq(users.id, usuarioId)).limit(1)
    return fila?.personaId ?? null
  }

  async reemplazar(id: string, fecha: string, registros: RegistroAsistencia[], actorId: string,
    scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [actividad] = await tx.select({ id: activities.id }).from(activities)
        .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope)))
        .for('update').limit(1)
      if (!actividad) return false
      const ids = registros.map((r) => r.personaId)
      const personas = ids.length ? await tx.select({ id: people.id, barrioId: people.wardId })
        .from(people).where(and(inArray(people.id, ids), eq(people.isActive, true),
          isNull(people.anonymizedAt), stakeFilter(people.stakeId, scope))) : []
      if (personas.length !== ids.length) throw new PersonaInvalida()
      const participantes = ids.length ? await tx.select({ id: participantProfiles.personId })
        .from(participantProfiles).where(inArray(participantProfiles.personId, ids)) : []
      if (participantes.length !== ids.length) throw new PersonaNoParticipante()
      const barrios = new Map(personas.map((p) => [p.id, p.barrioId]))
      await tx.delete(attendance).where(and(eq(attendance.activityId, id), eq(attendance.sessionDate, fecha)))
      if (registros.length) await tx.insert(attendance).values(registros.map((r) => ({
        activityId: id, personId: r.personaId, sessionDate: fecha, wardId: barrios.get(r.personaId) ?? null,
        status: r.estado, confirmed: r.confirmado, notes: r.notas, recordedBy: actorId
      })))
      return true
    })
  }

  async sesion(id: string, fecha: string, scope: StakeScope) {
    const filas = await this.db.select({ personaId: attendance.personId, estado: attendance.status,
      confirmado: attendance.confirmed, notas: attendance.notes, barrioId: attendance.wardId }).from(attendance)
      .innerJoin(activities, eq(attendance.activityId, activities.id))
      .innerJoin(people, eq(attendance.personId, people.id))
      .where(and(eq(attendance.activityId, id), eq(attendance.sessionDate, fecha),
        stakeFilter(activities.stakeId, scope, { includeCenter: true }),
        stakeFilter(people.stakeId, scope)))
      .orderBy(asc(attendance.personId))
    return filas
  }

  async generarReporte(id: string, fecha: string, notas: string | null, actorId: string,
    scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [actividad] = await tx.select({ id: activities.id }).from(activities)
        .where(and(eq(activities.id, id), stakeFilter(activities.stakeId, scope)))
        .for('update').limit(1)
      if (!actividad) return null
      const condicion = and(eq(attendance.activityId, id), eq(attendance.sessionDate, fecha))
      const [totales] = await tx.select({ esperados: count(),
        presentes: sql<number>`coalesce(sum(${presente}), 0)::integer`,
        confirmados: sql<number>`coalesce(sum(case when ${attendance.confirmed} then 1 else 0 end), 0)::integer`,
        porcentaje })
        .from(attendance).where(condicion)
      const grupos = await tx.select({ barrioId: attendance.wardId, esperados: count(),
        presentes: sql<number>`coalesce(sum(${presente}), 0)::integer`, porcentaje })
        .from(attendance).where(condicion).groupBy(attendance.wardId)
        .orderBy(asc(attendance.wardId))
      const [fila] = await tx.insert(attendanceReports).values({ activityId: id, sessionDate: fecha,
        totalExpected: totales.esperados, totalPresent: totales.presentes, totalConfirmed: totales.confirmados,
        attendancePercentage: totales.porcentaje, wardBreakdown: grupos, notes: notas,
        generatedBy: actorId }).returning()
      return mapReporte(fila)
    })
  }

  // Mismas columnas que los PDF de Confirmados y de Asistencia real del Centro JAS.
  async listado(id: string, fecha: string, tipo: TipoListado, scope: StakeScope) {
    const sesion = and(eq(attendance.activityId, id), eq(attendance.sessionDate, fecha),
      stakeFilter(people.stakeId, scope))
    const filas = await this.db.select({ nombre: people.fullName, celular: people.phone,
      fechaNacimiento: people.birthDate, miembro: participantProfiles.isMember,
      edad: sql<number | null>`extract(year from age(${people.birthDate}))::integer`,
      estaca: stakes.name, barrio: wards.name, confirmado: attendance.confirmed, estado: attendance.status })
      .from(attendance).innerJoin(people, eq(attendance.personId, people.id))
      .innerJoin(participantProfiles, eq(participantProfiles.personId, people.id))
      .innerJoin(stakes, eq(people.stakeId, stakes.id)).leftJoin(wards, eq(people.wardId, wards.id))
      .where(sesion).orderBy(asc(people.fullName), asc(people.id))
    const asistio = (f: { estado: string }) => f.estado === 'Presente' || f.estado === 'Tarde'
    const elegidas = filas.filter((f) => tipo === 'confirmados' ? f.confirmado : asistio(f))
    return { actividadId: id, fecha, tipo, confirmaron: filas.filter((f) => f.confirmado).length,
      asistenciaReal: filas.filter(asistio).length, enEsteReporte: elegidas.length,
      filas: elegidas.map(({ nombre, celular, fechaNacimiento, miembro, edad, estaca, barrio }) =>
        ({ nombre, celular, fechaNacimiento, miembro, edad, estaca, barrio })) }
  }

  async reportes(filtro: { actividadId?: string; page: number; limit: number }, scope: StakeScope) {
    const condicion = and(stakeFilter(activities.stakeId, scope, { includeCenter: true }),
      filtro.actividadId ? eq(attendanceReports.activityId, filtro.actividadId) : undefined)
    const [filas, [total]] = await Promise.all([
      this.db.select({ reporte: attendanceReports }).from(attendanceReports)
        .innerJoin(activities, eq(attendanceReports.activityId, activities.id)).where(condicion)
        .orderBy(desc(attendanceReports.createdAt), desc(attendanceReports.id))
        .limit(filtro.limit).offset((filtro.page - 1) * filtro.limit),
      this.db.select({ total: count() }).from(attendanceReports)
        .innerJoin(activities, eq(attendanceReports.activityId, activities.id)).where(condicion)
    ])
    return { items: filas.map((f) => mapReporte(f.reporte)), total: total.total }
  }

  async historial(personaId: string, scope: StakeScope) {
    const condicion = and(eq(attendance.personId, personaId),
      stakeFilter(people.stakeId, scope),
      stakeFilter(activities.stakeId, scope, { includeCenter: true }))
    const [items, [totales]] = await Promise.all([
      this.db.select({ actividadId: attendance.activityId, fecha: attendance.sessionDate,
        estado: attendance.status, barrioId: attendance.wardId }).from(attendance)
        .innerJoin(people, eq(attendance.personId, people.id))
        .innerJoin(activities, eq(attendance.activityId, activities.id)).where(condicion)
        .orderBy(desc(attendance.sessionDate), desc(attendance.activityId)),
      this.db.select({ total: count(), presentes: sql<number>`coalesce(sum(${presente}), 0)::integer` })
        .from(attendance).innerJoin(people, eq(attendance.personId, people.id))
        .innerJoin(activities, eq(attendance.activityId, activities.id)).where(condicion)
    ])
    return { items, total: totales.total, presentes: totales.presentes }
  }
}
