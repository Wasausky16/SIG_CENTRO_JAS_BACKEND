import { Inject, Injectable } from '@nestjs/common'
import { and, count, desc, eq } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { activities, attendanceDocuments, users } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { DocumentoAsistenciaRepository, type CambiosDocumento, type DatosDocumento,
  type FiltroDocumentos } from '../application/ports/documento-asistencia.repository'
import type { CategoriaDocumento, DocumentoGuardado } from '../domain/documento-asistencia'

const columnas = {
  id: attendanceDocuments.id, actividadId: attendanceDocuments.activityId, clave: attendanceDocuments.fileKey,
  nombreArchivo: attendanceDocuments.fileName, mime: attendanceDocuments.mimeType,
  tamanoBytes: attendanceDocuments.sizeBytes, asistentes: attendanceDocuments.reportedAttendees,
  observaciones: attendanceDocuments.notes, subidoEn: attendanceDocuments.uploadedAt,
  subidoPor: users.displayName, actividadCodigo: activities.code, actividadTitulo: activities.title,
  fechaActividad: activities.startDate, estacaId: activities.stakeId
}

const categoria = (mime: string): CategoriaDocumento =>
  mime === 'application/pdf' ? 'pdf' : mime.startsWith('image/') ? 'imagen' : 'excel'

type Fila = Awaited<ReturnType<DocumentoAsistenciaDrizzleRepository['filas']>>[number]

const convertir = (f: Fila): DocumentoGuardado => ({
  id: f.id, actividadId: f.actividadId, actividadCodigo: f.actividadCodigo, actividadTitulo: f.actividadTitulo,
  fechaActividad: f.fechaActividad, nombreArchivo: f.nombreArchivo, tipoArchivo: categoria(f.mime),
  tamanoBytes: f.tamanoBytes, totalAsistentesReportados: f.asistentes, observaciones: f.observaciones,
  subidoPor: f.subidoPor, subidoEn: f.subidoEn, clave: f.clave, mime: f.mime, estacaId: f.estacaId
})

@Injectable()
export class DocumentoAsistenciaDrizzleRepository extends DocumentoAsistenciaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  // El alcance lo da la actividad: el documento hereda su Estaca (o es del Centro si la actividad lo es).
  private consulta() {
    return this.db.select(columnas).from(attendanceDocuments)
      .innerJoin(activities, eq(activities.id, attendanceDocuments.activityId))
      .leftJoin(users, eq(users.id, attendanceDocuments.uploadedBy))
  }

  filas(donde: ReturnType<typeof and>, limite = 1, desplazamiento = 0) {
    return this.consulta().where(donde).orderBy(desc(attendanceDocuments.uploadedAt), desc(attendanceDocuments.id))
      .limit(limite).offset(desplazamiento)
  }

  async listar(f: FiltroDocumentos, scope: StakeScope) {
    const where = and(stakeFilter(activities.stakeId, scope, { includeCenter: true }),
      f.actividadId ? eq(attendanceDocuments.activityId, f.actividadId) : undefined)
    const [filas, [conteo]] = await Promise.all([
      this.filas(where, f.limit, (f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(attendanceDocuments)
        .innerJoin(activities, eq(activities.id, attendanceDocuments.activityId)).where(where)
    ])
    return { items: filas.map(convertir), total: conteo.total }
  }

  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.filas(and(eq(attendanceDocuments.id, id),
      stakeFilter(activities.stakeId, scope, { includeCenter: true })))
    return fila ? convertir(fila) : null
  }

  async estacaDeActividad(actividadId: string, scope: StakeScope) {
    const [fila] = await this.db.select({ estacaId: activities.stakeId }).from(activities)
      .where(and(eq(activities.id, actividadId), stakeFilter(activities.stakeId, scope, { includeCenter: true })))
      .limit(1)
    return fila ?? null
  }

  async crear(d: DatosDocumento, actorId: string) {
    const [{ id }] = await this.db.insert(attendanceDocuments).values({
      activityId: d.actividadId, fileKey: d.clave, fileName: d.nombreArchivo, mimeType: d.mime,
      sizeBytes: d.tamanoBytes, reportedAttendees: d.totalAsistentesReportados, notes: d.observaciones,
      uploadedBy: actorId
    }).returning({ id: attendanceDocuments.id })
    const [fila] = await this.filas(eq(attendanceDocuments.id, id))
    return convertir(fila)
  }

  async actualizar(id: string, cambios: CambiosDocumento, scope: StakeScope) {
    if (!await this.buscar(id, scope)) return null
    await this.db.update(attendanceDocuments).set({
      ...(cambios.totalAsistentesReportados !== undefined && { reportedAttendees: cambios.totalAsistentesReportados }),
      ...(cambios.observaciones !== undefined && { notes: cambios.observaciones })
    }).where(eq(attendanceDocuments.id, id))
    return this.buscar(id, scope)
  }

  async eliminar(id: string, scope: StakeScope) {
    if (!await this.buscar(id, scope)) return false
    const [fila] = await this.db.delete(attendanceDocuments).where(eq(attendanceDocuments.id, id))
      .returning({ id: attendanceDocuments.id })
    return Boolean(fila)
  }
}
