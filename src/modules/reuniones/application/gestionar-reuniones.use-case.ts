import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AcuerdoNoEncontrado, AcuerdoYaVinculado, ReferenciaReunionInvalida, ReunionNoEncontrada,
  TransicionAcuerdoInvalida, type Acuerdo, type Reunion } from '../domain/reunion'
import { ESTADOS_ABIERTOS, ESTADOS_CERRADOS, limpiarNota, puedeReportar, puedeVerificar } from '../domain/verificacion'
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
    const actual = await this.repo.buscarAcuerdo(id, acuerdoId, scope)
    if (!actual) throw new AcuerdoNoEncontrado()
    this.validarEdicion(actual, datos)
    if (datos.responsableId && !await this.repo.integrantesValidos([datos.responsableId], reunion.estacaId)) {
      throw new ReferenciaReunionInvalida()
    }
    const acuerdo = await this.repo.editarAcuerdo(id, acuerdoId, datos, scope)
    if (!acuerdo) throw new AcuerdoNoEncontrado()
    await this.audit.record({ actorUserId: actorId, action: 'acuerdo.editado', entity: 'acuerdo', entityId: acuerdoId })
    return this.respuestaAcuerdo(acuerdo)
  }
  /** El responsable (o presidencia en su nombre) dice que el acuerdo está hecho. Aún no cuenta como cumplido. */
  async reportarAcuerdo(id: string, acuerdoId: string, nota: string | null | undefined, actor: AuthUser, scope: StakeScope) {
    await this.editable(id, scope)
    const actual = await this.acuerdoDe(id, acuerdoId, scope)
    if (!puedeReportar(actor.role, await this.repo.personaDeUsuario(actor.id), actual.responsableId)) throw new AccessDeniedError()
    if (!ESTADOS_ABIERTOS.includes(actual.estado)) throw new TransicionAcuerdoInvalida('Solo un acuerdo pendiente o en progreso puede reportarse')
    const acuerdo = await this.repo.reportarAcuerdo(id, acuerdoId, actor.id, limpiarNota(nota), new Date())
    if (!acuerdo) throw new TransicionAcuerdoInvalida('El acuerdo ya cambió de estado; recarga la página')
    await this.audit.record({ actorUserId: actor.id, action: 'acuerdo.reportado', entity: 'acuerdo', entityId: acuerdoId })
    return this.respuestaAcuerdo(acuerdo)
  }
  /** Presidencia confirma que el acuerdo realmente se cumplió. Solo desde "Reportado" y no sobre el propio acuerdo. */
  async verificarAcuerdo(id: string, acuerdoId: string, actor: AuthUser, scope: StakeScope) {
    await this.editable(id, scope)
    const actual = await this.acuerdoDe(id, acuerdoId, scope)
    if (!puedeVerificar(actor.role, await this.repo.personaDeUsuario(actor.id), actual.responsableId)) throw new AccessDeniedError()
    if (actual.estado !== 'Reportado') throw new TransicionAcuerdoInvalida('Solo se verifica un acuerdo que el responsable ya reportó')
    const acuerdo = await this.repo.verificarAcuerdo(id, acuerdoId, actor.id, new Date())
    if (!acuerdo) throw new TransicionAcuerdoInvalida('El acuerdo ya cambió de estado; recarga la página')
    await this.audit.record({ actorUserId: actor.id, action: 'acuerdo.verificado', entity: 'acuerdo', entityId: acuerdoId })
    return this.respuestaAcuerdo(acuerdo)
  }
  /** Presidencia no acepta el reporte: el acuerdo vuelve a "En progreso" y queda el motivo en la auditoría. */
  async rechazarReporte(id: string, acuerdoId: string, motivo: string, actor: AuthUser, scope: StakeScope) {
    await this.editable(id, scope)
    const actual = await this.acuerdoDe(id, acuerdoId, scope)
    if (!puedeVerificar(actor.role, await this.repo.personaDeUsuario(actor.id), actual.responsableId)) throw new AccessDeniedError()
    if (actual.estado !== 'Reportado') throw new TransicionAcuerdoInvalida('Solo se rechaza un acuerdo que el responsable ya reportó')
    const acuerdo = await this.repo.rechazarReporte(id, acuerdoId)
    if (!acuerdo) throw new TransicionAcuerdoInvalida('El acuerdo ya cambió de estado; recarga la página')
    await this.audit.record({ actorUserId: actor.id, action: 'acuerdo.reporte_rechazado', entity: 'acuerdo', entityId: acuerdoId,
      metadata: { motivo: limpiarNota(motivo) ?? undefined } })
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
  private async acuerdoDe(id: string, acuerdoId: string, scope: StakeScope): Promise<Acuerdo> {
    const acuerdo = await this.repo.buscarAcuerdo(id, acuerdoId, scope)
    if (!acuerdo) throw new AcuerdoNoEncontrado()
    return acuerdo
  }
  // La edición normal no puede dar por cumplido ni reabrir un acuerdo: eso pasa solo por reportar, verificar o rechazar.
  private validarEdicion(actual: Acuerdo, datos: Partial<DatosAcuerdo>) {
    if (datos.estado === 'Reportado' || datos.estado === 'Cumplido') {
      throw new TransicionAcuerdoInvalida('Un acuerdo se reporta y se verifica con su propia acción')
    }
    if (!ESTADOS_CERRADOS.includes(actual.estado)) return
    const cambiaContenido = datos.texto !== undefined || datos.responsableId !== undefined || datos.plazo !== undefined
    if (cambiaContenido || (datos.estado !== undefined && datos.estado !== 'Cancelado')) {
      throw new TransicionAcuerdoInvalida('Un acuerdo reportado o verificado ya no se edita')
    }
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
