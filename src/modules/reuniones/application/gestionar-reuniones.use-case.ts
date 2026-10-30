import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AcuerdoNoEncontrado, AcuerdoYaVinculado, ReferenciaReunionInvalida,
  ReunionNoEncontrada, type Acuerdo, type Reunion } from '../domain/reunion'
import { type DatosAcuerdo, type DatosReunion, type FiltroReuniones, ReunionRepository } from './ports/reunion.repository'

@Injectable()
export class GestionarReuniones {
  constructor(private readonly repo: ReunionRepository, private readonly audit: AuditLog) {}
  async listar(filtro: FiltroReuniones, scope: StakeScope) {
    const resultado = await this.repo.listar(filtro, scope)
    const ids = resultado.items.map((r) => r.id)
    const [asistentes, acuerdos] = await Promise.all([this.repo.asistentesDe(ids), this.repo.acuerdosDe(ids)])
    const items = resultado.items.map((r) => ({ ...this.respuesta(r), asistentes: asistentes.get(r.id) ?? [],
      acuerdos: (acuerdos.get(r.id) ?? []).map(this.respuestaAcuerdo) }))
    return { ...resultado, items, page: filtro.page, limit: filtro.limit }
  }
  async obtener(id: string, scope: StakeScope) {
    const reunion = await this.visible(id, scope)
    const [asistentes, acuerdos] = await Promise.all([
      this.repo.asistentes(id), this.repo.acuerdos(id, scope)
    ])
    return { ...this.respuesta(reunion), asistentes, acuerdos: acuerdos.map(this.respuestaAcuerdo) }
  }
  async crear(datos: DatosReunion, actorId: string, scope: StakeScope) {
    this.escritura(scope, datos.estacaId ?? null)
    await this.referencias(datos, datos.estacaId ?? null)
    const reunion = await this.repo.crear(datos, actorId)
    await this.audit.record({ actorUserId: actorId, action: 'reunion.creada', entity: 'reunion', entityId: reunion.id })
    return this.respuesta(reunion)
  }
  async editar(id: string, datos: Partial<DatosReunion>, actorId: string, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    const estacaId = datos.estacaId === undefined ? actual.estacaId : datos.estacaId
    if (estacaId !== actual.estacaId) throw new ReferenciaReunionInvalida()
    this.escritura(scope, estacaId ?? null)
    await this.referencias({ ...datos, liderId: datos.liderId === undefined ? actual.liderId : datos.liderId },
      estacaId ?? null)
    const reunion = await this.repo.editar(id, datos, scope)
    if (!reunion) throw new ReunionNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'reunion.editada', entity: 'reunion', entityId: id })
    return this.respuesta(reunion)
  }
  async eliminar(id: string, actorId: string, scope: StakeScope) {
    await this.editable(id, scope)
    if (!await this.repo.eliminar(id, scope)) throw new ReunionNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'reunion.eliminada', entity: 'reunion', entityId: id })
  }
  async asignarAsistentes(id: string, personas: string[], actorId: string, scope: StakeScope) {
    const reunion = await this.editable(id, scope)
    if (!await this.repo.integrantesValidos(personas, reunion.estacaId)) throw new ReferenciaReunionInvalida()
    if (!await this.repo.reemplazarAsistentes(id, personas, scope)) throw new ReunionNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'reunion.asistentes_editados', entity: 'reunion', entityId: id })
    return this.obtener(id, scope)
  }
  async acuerdos(id: string, scope: StakeScope) {
    await this.visible(id, scope)
    return (await this.repo.acuerdos(id, scope)).map(this.respuestaAcuerdo)
  }
  async crearAcuerdo(id: string, datos: DatosAcuerdo, actorId: string, scope: StakeScope) {
    const reunion = await this.editable(id, scope)
    if (!await this.repo.integrantesValidos([datos.responsableId], reunion.estacaId)) {
      throw new ReferenciaReunionInvalida()
    }
    const acuerdo = await this.repo.crearAcuerdo(id, datos, scope)
    if (!acuerdo) throw new ReunionNoEncontrada()
    await this.audit.record({ actorUserId: actorId, action: 'acuerdo.creado', entity: 'acuerdo', entityId: acuerdo.id })
    return this.respuestaAcuerdo(acuerdo)
  }
  async editarAcuerdo(id: string, acuerdoId: string, datos: Partial<DatosAcuerdo>,
    actorId: string, scope: StakeScope) {
    const reunion = await this.editable(id, scope)
    if (!await this.repo.buscarAcuerdo(id, acuerdoId, scope)) throw new AcuerdoNoEncontrado()
    if (datos.responsableId && !await this.repo.integrantesValidos([datos.responsableId], reunion.estacaId)) {
      throw new ReferenciaReunionInvalida()
    }
    const acuerdo = await this.repo.editarAcuerdo(id, acuerdoId, datos, scope)
    if (!acuerdo) throw new AcuerdoNoEncontrado()
    await this.audit.record({ actorUserId: actorId, action: 'acuerdo.editado', entity: 'acuerdo', entityId: acuerdoId })
    return this.respuestaAcuerdo(acuerdo)
  }
  async crearTarea(id: string, acuerdoId: string, actorId: string, scope: StakeScope) {
    await this.editable(id, scope)
    const resultado = await this.repo.crearTareaDeAcuerdo(id, acuerdoId, actorId, scope)
    if (!resultado) throw new AcuerdoNoEncontrado()
    if (resultado === 'vinculado') throw new AcuerdoYaVinculado()
    await this.audit.record({ actorUserId: actorId, action: 'acuerdo.tarea_creada', entity: 'acuerdo', entityId: acuerdoId })
    return resultado
  }
  private async visible(id: string, scope: StakeScope): Promise<Reunion> {
    const reunion = await this.repo.buscar(id, scope)
    if (!reunion) throw new ReunionNoEncontrada()
    return reunion
  }
  private async editable(id: string, scope: StakeScope) {
    const reunion = await this.visible(id, scope)
    this.escritura(scope, reunion.estacaId)
    return reunion
  }
  private escritura(scope: StakeScope, estacaId: string | null) {
    if (!canWriteStake(scope, estacaId)) throw new AccessDeniedError()
  }
  private async referencias(datos: Partial<DatosReunion>, estacaId: string | null) {
    if (estacaId && !await this.repo.estacaValida(estacaId)) throw new ReferenciaReunionInvalida()
    if (datos.tipoId && !await this.repo.tipoValido(datos.tipoId)) throw new ReferenciaReunionInvalida()
    if (datos.liderId && !await this.repo.integrantesValidos([datos.liderId], estacaId)) {
      throw new ReferenciaReunionInvalida()
    }
  }
  private respuesta(r: Reunion) {
    return { ...r, iniciaEn: r.iniciaEn.toISOString(), creadoEn: r.creadoEn.toISOString(),
      actualizadoEn: r.actualizadoEn.toISOString() }
  }
  private respuestaAcuerdo(a: Acuerdo) {
    return { ...a, creadoEn: a.creadoEn.toISOString(), actualizadoEn: a.actualizadoEn.toISOString() }
  }
}
