import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { type DatosTarea, type FiltroTareas, TareaRepository, TaskSyncPort } from './ports/tarea.repository'
import { ReferenciaTareaInvalida, TareaNoEncontrada, type Tarea } from '../domain/tarea'

@Injectable()
export class GestionarTareas {
  constructor(private readonly repo: TareaRepository, private readonly syncPort: TaskSyncPort,
    private readonly audit: AuditLog) {}

  async listar(filtro: FiltroTareas, scope: StakeScope) {
    const resultado = await this.repo.listar(filtro, scope)
    return { ...resultado, items: resultado.items.map(this.respuesta), page: filtro.page, limit: filtro.limit }
  }
  async obtener(id: string, scope: StakeScope) { return this.respuesta(await this.visible(id, scope)) }

  async crear(datos: DatosTarea, actorId: string, scope: StakeScope) {
    this.escritura(scope, datos.estacaId ?? null)
    await this.referencias(datos, datos.estacaId ?? null)
    const tarea = await this.repo.crear(datos, actorId)
    await this.audit.record({ actorUserId: actorId, action: 'tarea.creada', entity: 'tarea', entityId: tarea.id })
    return this.respuesta(tarea)
  }
  async editar(id: string, datos: Partial<DatosTarea>, actorId: string, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    const estacaId = datos.estacaId === undefined ? actual.estacaId : datos.estacaId
    if (estacaId !== actual.estacaId) throw new ReferenciaTareaInvalida()
    this.escritura(scope, estacaId ?? null)
    await this.referencias({
      responsableId: datos.responsableId === undefined ? actual.responsableId : datos.responsableId,
      actividadId: datos.actividadId === undefined ? actual.actividadId : datos.actividadId,
      estacaId
    }, estacaId ?? null)
    const tarea = await this.repo.editar(id, datos, scope)
    if (!tarea) throw new TareaNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'tarea.editada', entity: 'tarea', entityId: id })
    return this.respuesta(tarea)
  }
  async eliminar(id: string, actorId: string, scope: StakeScope) {
    await this.editable(id, scope)
    if (!await this.repo.eliminar(id, scope)) throw new TareaNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'tarea.eliminada', entity: 'tarea', entityId: id })
  }
  async sincronizar(id: string, actorId: string, scope: StakeScope) {
    const tarea = await this.editable(id, scope)
    try {
      const tarjeta = await this.syncPort.sync(tarea)
      if (!tarjeta?.id?.trim()) throw new Error('El servicio no devolvió un id de tarjeta')
      const guardada = await this.repo.marcarSincronizada(id, tarjeta, scope)
      if (!guardada) throw new TareaNoEncontrada()
      await this.audit.record({ actorUserId: actorId, action: 'tarea.sincronizada', entity: 'tarea', entityId: id })
      return this.respuesta(guardada)
    } catch (error) {
      if (error instanceof TareaNoEncontrada) throw error
      // El error externo no se expone ni se registra: puede contener credenciales o datos personales.
      const mensaje = error instanceof Error && error.message === 'La sincronización con Trello no está configurada'
        ? error.message : 'Falló la sincronización con el servicio externo'
      const guardada = await this.repo.marcarFallida(id, mensaje, scope)
      if (!guardada) throw new TareaNoEncontrada()
      await this.audit.record({ actorUserId: actorId, action: 'tarea.sincronizacion_fallida', entity: 'tarea', entityId: id })
      return this.respuesta(guardada)
    }
  }
  private async visible(id: string, scope: StakeScope): Promise<Tarea> {
    const tarea = await this.repo.buscar(id, scope)
    if (!tarea) throw new TareaNoEncontrada()
    return tarea
  }
  private async editable(id: string, scope: StakeScope) {
    const tarea = await this.visible(id, scope)
    this.escritura(scope, tarea.estacaId)
    return tarea
  }
  private escritura(scope: StakeScope, estacaId: string | null) {
    if (!canWriteStake(scope, estacaId)) throw new AccessDeniedError()
  }
  private async referencias(datos: Partial<DatosTarea>, estacaId: string | null) {
    if (estacaId && !await this.repo.estacaValida(estacaId)) throw new ReferenciaTareaInvalida()
    if (datos.responsableId && !await this.repo.personaValida(datos.responsableId, estacaId)) {
      throw new ReferenciaTareaInvalida()
    }
    if (datos.actividadId && !await this.repo.actividadValida(datos.actividadId, estacaId)) {
      throw new ReferenciaTareaInvalida()
    }
  }
  private respuesta(t: Tarea) {
    return { ...t, creadoEn: t.creadoEn.toISOString(), actualizadoEn: t.actualizadoEn.toISOString(),
      trelloSyncedAt: t.trelloSyncedAt?.toISOString() ?? null }
  }
}
