import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { RecursoNoEncontrado, type RegistroAsistencia, type TipoListado } from '../domain/asistencia'
import { AsistenciaRepository } from './ports/asistencia.repository'

@Injectable()
export class GestionarAsistencia {
  constructor(private readonly repo: AsistenciaRepository, private readonly auditoria: AuditLog) {}

  async reemplazar(id: string, fecha: string, registros: RegistroAsistencia[], actor: AuthUser,
    scope: StakeScope) {
    await this.actividadEditable(id, scope)
    if (!await this.repo.reemplazar(id, fecha, registros, actor.id, scope)) throw new RecursoNoEncontrado()
    await this.auditoria.record({ actorUserId: actor.id, action: 'asistencia.reemplazada',
      entity: 'actividad', entityId: id })
    return { actividadId: id, fecha, registros: await this.repo.sesion(id, fecha, scope) }
  }

  async sesion(id: string, fecha: string, scope: StakeScope) {
    if (!await this.repo.actividad(id, scope)) throw new RecursoNoEncontrado()
    return { actividadId: id, fecha, registros: await this.repo.sesion(id, fecha, scope) }
  }

  async listado(id: string, fecha: string, tipo: TipoListado, scope: StakeScope) {
    if (!await this.repo.actividad(id, scope)) throw new RecursoNoEncontrado()
    return this.repo.listado(id, fecha, tipo, scope)
  }

  async generarReporte(id: string, fecha: string, notas: string | null, actor: AuthUser,
    scope: StakeScope) {
    await this.actividadEditable(id, scope)
    const reporte = await this.repo.generarReporte(id, fecha, notas, actor.id, scope)
    if (!reporte) throw new RecursoNoEncontrado()
    await this.auditoria.record({ actorUserId: actor.id, action: 'asistencia.reporte_generado',
      entity: 'reporte_asistencia', entityId: reporte.id })
    return this.reporteRespuesta(reporte)
  }

  async reportes(filtro: { actividadId?: string; page: number; limit: number }, scope: StakeScope) {
    const resultado = await this.repo.reportes(filtro, scope)
    return { ...resultado, items: resultado.items.map((r) => this.reporteRespuesta(r)),
      page: filtro.page, limit: filtro.limit }
  }

  async historial(personaId: string, actor: AuthUser, scope: StakeScope) {
    if (actor.role === 'voluntario' && await this.repo.personaDeUsuario(actor.id) !== personaId) {
      throw new RecursoNoEncontrado()
    }
    if (!await this.repo.personaVisible(personaId, scope)) throw new RecursoNoEncontrado()
    return this.repo.historial(personaId, scope)
  }

  private async actividadEditable(id: string, scope: StakeScope) {
    const actividad = await this.repo.actividad(id, scope)
    if (!actividad) throw new RecursoNoEncontrado()
    if (!canWriteStake(scope, actividad.estacaId)) throw new AccessDeniedError()
  }

  private reporteRespuesta(reporte: import('../domain/asistencia').ReporteAsistencia) {
    return { ...reporte, generadoEn: reporte.generadoEn.toISOString() }
  }
}
