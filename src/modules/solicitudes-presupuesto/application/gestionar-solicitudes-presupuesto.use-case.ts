import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { RendicionNoEditable, SIGUIENTE_ESTADO, SolicitudNoEditable, TransicionInvalida, type EstadoSolicitud,
  type SolicitudPresupuesto } from '../domain/solicitud-presupuesto'
import { SolicitudPresupuestoRepository, type DatosSolicitud,
  type FiltroSolicitudes } from './ports/solicitud-presupuesto.repository'

const hoy = () => new Date().toISOString().slice(0, 10)

@Injectable()
export class GestionarSolicitudesPresupuesto {
  constructor(private readonly repo: SolicitudPresupuestoRepository, private readonly audit: AuditLog) {}

  private respuesta(s: SolicitudPresupuesto) {
    return { ...s, moneda: 'PEN' as const,
      creadoEn: s.creadoEn.toISOString(), actualizadoEn: s.actualizadoEn.toISOString() }
  }

  async listar(filtro: FiltroSolicitudes, scope: StakeScope) {
    const resultado = await this.repo.listar(filtro, scope)
    return { ...resultado, items: resultado.items.map((s) => this.respuesta(s)),
      page: filtro.page, limit: filtro.limit }
  }

  async crear(datos: DatosSolicitud, actorId: string, scope: StakeScope) {
    await this.validar(datos, scope)
    const s = await this.repo.crear(datos, actorId)
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.solicitud.creada',
      entity: 'budget_request', entityId: s.id })
    return this.respuesta(s)
  }

  async editar(id: string, datos: DatosSolicitud, actorId: string, scope: StakeScope) {
    const actual = await this.existente(id, scope)
    if (actual.estado !== 'Solicitado') throw new SolicitudNoEditable()
    await this.validar(datos, scope)
    const s = await this.repo.editar(id, datos, scope)
    if (!s) throw new SolicitudNoEditable()
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.solicitud.editada',
      entity: 'budget_request', entityId: id })
    return this.respuesta(s)
  }

  desembolsar(id: string, actorId: string, scope: StakeScope) {
    return this.avanzar(id, 'Desembolsado', {}, actorId, scope)
  }

  reportar(id: string, rendicion: { numeroComprobante: string | null; notasAuditoria: string | null },
    actorId: string, scope: StakeScope) {
    return this.avanzar(id, 'Reportado', rendicion, actorId, scope)
  }

  async editarRendicion(id: string, rendicion: { numeroComprobante: string | null; notasAuditoria: string | null },
    actorId: string, scope: StakeScope) {
    const actual = await this.existente(id, scope)
    if (actual.estado !== 'Reportado') throw new RendicionNoEditable()
    const s = await this.repo.editarRendicion(id, rendicion, scope)
    if (!s) throw new RendicionNoEditable()
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.solicitud.rendicion_editada',
      entity: 'budget_request', entityId: id })
    return this.respuesta(s)
  }

  async eliminar(id: string, actorId: string, scope: StakeScope) {
    const actual = await this.existente(id, scope)
    if (actual.estado !== 'Solicitado') throw new SolicitudNoEditable()
    if (!await this.repo.eliminar(id, scope)) throw new SolicitudNoEditable()
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.solicitud.eliminada',
      entity: 'budget_request', entityId: id })
  }

  private async avanzar(id: string, pedido: EstadoSolicitud,
    extra: { numeroComprobante?: string | null; notasAuditoria?: string | null },
    actorId: string, scope: StakeScope) {
    const actual = await this.existente(id, scope)
    if (SIGUIENTE_ESTADO[actual.estado] !== pedido) throw new TransicionInvalida(actual.estado, pedido)
    const s = await this.repo.avanzar(id, actual.estado, { estado: pedido, fecha: hoy(), ...extra }, scope)
    if (!s) throw new TransicionInvalida(actual.estado, pedido)
    await this.audit.recordOrFail({ actorUserId: actorId, action: `finanzas.solicitud.${pedido.toLowerCase()}`,
      entity: 'budget_request', entityId: id })
    return this.respuesta(s)
  }

  // El repositorio ya filtra por alcance: una solicitud de otra Estaca se ve como inexistente.
  private async existente(id: string, scope: StakeScope) {
    const s = await this.repo.buscar(id, scope)
    if (!s) throw new NotFoundException('Solicitud no encontrada')
    return s
  }

  private async validar(datos: DatosSolicitud, scope: StakeScope) {
    if (!canWriteStake(scope, datos.estacaId)) throw new AccessDeniedError()
    if (!await this.repo.referenciasValidas(datos, datos.estacaId)) throw new BadRequestException('Referencia inválida')
  }
}
