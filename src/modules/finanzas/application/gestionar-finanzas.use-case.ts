import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { TransaccionRepository, type DatosTransaccion, type FiltroTransacciones } from './ports/transaccion.repository'
import { filaCsv, type Transaccion } from '../domain/transaccion'

@Injectable()
export class GestionarFinanzas {
  constructor(private readonly repo: TransaccionRepository, private readonly audit: AuditLog) {}

  private respuesta(t: Transaccion) {
    return { ...t, moneda: 'PEN' as const,
      creadoEn: t.creadoEn.toISOString(), actualizadoEn: t.actualizadoEn.toISOString() }
  }
  async listar(f: FiltroTransacciones, scope: StakeScope) {
    const resultado = await this.repo.listar(f, scope)
    return { ...resultado, items: resultado.items.map((t) => this.respuesta(t)), page: f.page, limit: f.limit }
  }
  async resumen(f: Pick<FiltroTransacciones, 'estacaId' | 'desde' | 'hasta'>, scope: StakeScope) {
    return { ...await this.repo.resumen(f, scope), moneda: 'PEN' as const }
  }
  async exportar(f: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope) {
    const filas = await this.repo.exportar(f, scope)
    return ['id,tipo,importe,moneda,fecha,estacaId,actividadId,metodoPago',
      ...filas.map((t) => filaCsv([t.id, t.tipo, t.importe, 'PEN', t.fecha,
        t.estacaId ?? '', t.actividadId ?? '', t.metodoPago]))].join('\r\n') + '\r\n'
  }
  async crear(datos: DatosTransaccion, actorId: string, scope: StakeScope) {
    const estacaId = datos.estacaId ?? null
    if (!canWriteStake(scope, estacaId)) throw new AccessDeniedError()
    if (!await this.repo.referenciasValidas(datos, estacaId)) throw new BadRequestException('Referencia inválida')
    const t = await this.repo.crear(datos, actorId)
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.transaccion.creada', entity: 'financial_transaction', entityId: t.id })
    return this.respuesta(t)
  }
  async editar(id: string, datos: Partial<DatosTransaccion>, actorId: string, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    const estacaId = datos.estacaId === undefined ? actual.estacaId : datos.estacaId
    if (!canWriteStake(scope, estacaId ?? null)) throw new AccessDeniedError()
    if (!await this.repo.referenciasValidas({ ...datos,
      actividadId: datos.actividadId === undefined ? actual.actividadId : datos.actividadId
    }, estacaId ?? null)) throw new BadRequestException('Referencia inválida')
    const t = await this.repo.editar(id, datos, scope)
    if (!t) throw new NotFoundException('Transacción no encontrada')
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.transaccion.editada', entity: 'financial_transaction', entityId: id })
    return this.respuesta(t)
  }
  async eliminar(id: string, actorId: string, scope: StakeScope) {
    await this.editable(id, scope)
    if (!await this.repo.eliminar(id, scope)) throw new NotFoundException('Transacción no encontrada')
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'finanzas.transaccion.eliminada', entity: 'financial_transaction', entityId: id })
  }
  private async editable(id: string, scope: StakeScope) {
    const t = await this.repo.buscar(id, scope)
    if (!t) throw new NotFoundException('Transacción no encontrada')
    if (!canWriteStake(scope, t.estacaId)) throw new AccessDeniedError()
    return t
  }
}
