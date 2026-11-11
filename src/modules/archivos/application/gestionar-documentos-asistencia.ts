import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { detectarDocumento, MAX_DOCUMENTO_BYTES, type DocumentoAsistencia } from '../domain/documento-asistencia'
import { AlmacenamientoArchivos } from './ports/almacenamiento-archivos'
import { DocumentoAsistenciaRepository, type CambiosDocumento, type FiltroDocumentos } from './ports/documento-asistencia.repository'

export interface DocumentoEntrante {
  actividadId: string
  datos: Buffer
  nombre: string | null
  totalAsistentesReportados: number
  observaciones: string | null
}

@Injectable()
export class GestionarDocumentosAsistencia {
  constructor(private readonly repo: DocumentoAsistenciaRepository,
    private readonly archivos: AlmacenamientoArchivos, private readonly auditoria: AuditLog) {}

  private respuesta(d: DocumentoAsistencia) {
    return { ...d, subidoEn: d.subidoEn.toISOString() }
  }

  async listar(filtro: FiltroDocumentos, scope: StakeScope) {
    const r = await this.repo.listar(filtro, scope)
    return { ...r, items: r.items.map((d) => this.respuesta(d)), page: filtro.page, limit: filtro.limit }
  }

  async subir(entrante: DocumentoEntrante, actor: AuthUser, scope: StakeScope) {
    const actividad = await this.repo.estacaDeActividad(entrante.actividadId, scope)
    if (!actividad) throw new NotFoundException('Actividad no encontrada')
    if (!canWriteStake(scope, actividad.estacaId)) throw new AccessDeniedError()
    const tipo = detectarDocumento(entrante.datos)
    if (!tipo || entrante.datos.length === 0 || entrante.datos.length > MAX_DOCUMENTO_BYTES) {
      throw new BadRequestException('Documento inválido: se requiere PDF, Excel (xlsx/xls), JPEG, PNG o WebP de hasta 8 MB')
    }
    const clave = await this.archivos.guardar(entrante.datos, tipo.extension)
    try {
      const documento = await this.repo.crear({
        actividadId: entrante.actividadId, clave, nombreArchivo: entrante.nombre ?? `documento.${tipo.extension}`,
        mime: tipo.mime, tamanoBytes: entrante.datos.length,
        totalAsistentesReportados: entrante.totalAsistentesReportados, observaciones: entrante.observaciones
      }, actor.id)
      await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'asistencia.documento.subido',
        entity: 'attendance_document', entityId: documento.id })
      return this.respuesta(documento)
    } catch (error) {
      await this.archivos.borrar(clave)
      throw error
    }
  }

  async actualizar(id: string, cambios: CambiosDocumento, actor: AuthUser, scope: StakeScope) {
    const documento = await this.visible(id, scope)
    if (!canWriteStake(scope, documento.estacaId)) throw new AccessDeniedError()
    const actualizado = await this.repo.actualizar(id, cambios, scope)
    if (!actualizado) throw new NotFoundException('Documento no encontrado')
    await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'asistencia.documento.editado',
      entity: 'attendance_document', entityId: id })
    return this.respuesta(actualizado)
  }

  async leer(id: string, actor: AuthUser, scope: StakeScope) {
    const documento = await this.visible(id, scope)
    const datos = await this.archivos.leer(documento.clave)
    if (!datos) throw new NotFoundException('Documento no encontrado')
    await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'asistencia.documento.leido',
      entity: 'attendance_document', entityId: id })
    return { datos, mime: documento.mime, nombre: documento.nombreArchivo }
  }

  async eliminar(id: string, actor: AuthUser, scope: StakeScope) {
    const documento = await this.visible(id, scope)
    if (!canWriteStake(scope, documento.estacaId)) throw new AccessDeniedError()
    await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'asistencia.documento.eliminado',
      entity: 'attendance_document', entityId: id })
    if (!await this.repo.eliminar(id, scope)) throw new NotFoundException('Documento no encontrado')
    await this.archivos.borrar(documento.clave)
  }

  private async visible(id: string, scope: StakeScope) {
    const documento = await this.repo.buscar(id, scope)
    if (!documento) throw new NotFoundException('Documento no encontrado')
    return documento
  }
}
