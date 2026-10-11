import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import {
  ActividadNoEncontrada, EstadoInvalido, FechasInvalidas, ReferenciaInvalida,
  puedeTransicionar, saldoDecimal, type Actividad, type Asignacion, type EstadoActividad
} from '../domain/actividad'
import { ActividadRepository, PersonasVisibles, type DatosActividad, type FiltroActividades } from './ports/actividad.repository'

@Injectable()
export class GestionarActividades {
  constructor(private readonly repo: ActividadRepository, private readonly personas: PersonasVisibles) {}

  async listar(filtro: FiltroActividades, scope: StakeScope) {
    const resultado = await this.repo.listar(filtro, scope)
    return { ...resultado, items: resultado.items.map((a) => this.respuesta(a)), page: filtro.page, limit: filtro.limit }
  }

  async obtener(id: string, scope: StakeScope) {
    const actividad = await this.visible(id, scope)
    const [asignaciones, checklist] = await Promise.all([this.repo.asignaciones(id), this.repo.checklist(id)])
    return { ...this.respuesta(actividad), asignaciones, checklist }
  }

  async crear(datos: DatosActividad, actorId: string, scope: StakeScope) {
    this.escritura(scope, datos.estacaId ?? null)
    await this.validarReferencias(datos)
    this.fechas(datos.inicio, datos.fin)
    return this.respuesta(await this.repo.crear(datos, actorId))
  }

  async editar(id: string, datos: Partial<DatosActividad>, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    this.escritura(scope, datos.estacaId === undefined ? actual.estacaId : datos.estacaId)
    await this.validarReferencias(datos)
    this.fechas(datos.inicio === undefined ? actual.inicio : datos.inicio,
      datos.fin === undefined ? actual.fin : datos.fin)
    const editada = await this.repo.editar(id, datos, scope)
    if (!editada) throw new ActividadNoEncontrada()
    return this.respuesta(editada)
  }

  async eliminar(id: string, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    if (actual.estado !== 'Planificada') throw new EstadoInvalido()
    if (!await this.repo.eliminar(id, scope)) throw new EstadoInvalido()
  }

  async estado(id: string, siguiente: EstadoActividad, scope: StakeScope) {
    const actual = await this.editable(id, scope)
    if (!puedeTransicionar(actual.estado, siguiente)) throw new EstadoInvalido()
    const editada = await this.repo.cambiarEstado(id, actual.estado, siguiente, scope)
    if (!editada) throw new EstadoInvalido()
    return this.respuesta(editada)
  }

  async asignar(id: string, datos: Asignacion[], scope: StakeScope) {
    await this.editable(id, scope)
    if (!await this.personas.existen(datos.map((a) => a.personaId), scope)) throw new ReferenciaInvalida()
    if (!await this.repo.reemplazarAsignaciones(id, datos, scope)) throw new ActividadNoEncontrada()
    return this.obtener(id, scope)
  }

  async guardarChecklist(id: string, datos: { etiqueta: string; completado: boolean; posicion: number }[],
    scope: StakeScope) {
    await this.editable(id, scope)
    if (!await this.repo.reemplazarChecklist(id, datos, scope)) throw new ActividadNoEncontrada()
    return this.obtener(id, scope)
  }

  private async visible(id: string, scope: StakeScope): Promise<Actividad> {
    const actividad = await this.repo.buscar(id, scope)
    if (!actividad) throw new ActividadNoEncontrada()
    return actividad
  }
  private async editable(id: string, scope: StakeScope) {
    const actividad = await this.visible(id, scope)
    this.escritura(scope, actividad.estacaId)
    return actividad
  }
  private escritura(scope: StakeScope, estacaId: string | null) {
    if (!canWriteStake(scope, estacaId)) throw new AccessDeniedError()
  }
  private fechas(inicio?: string | null, fin?: string | null) {
    if (inicio && fin && fin < inicio) throw new FechasInvalidas()
  }
  private async validarReferencias(datos: Partial<DatosActividad>) {
    if (datos.tipoId && !await this.repo.tipoValido(datos.tipoId)) throw new ReferenciaInvalida()
    if (datos.estacaId && !await this.repo.estacaValida(datos.estacaId)) throw new ReferenciaInvalida()
  }
  private respuesta(a: Actividad) {
    const estimado = a.presupuestoEstimado ?? '0.00'
    return { id: a.id, codigo: a.codigo, titulo: a.titulo, descripcion: a.descripcion,
      tipoId: a.tipoId, estacaId: a.estacaId, inicio: a.inicio, fin: a.fin, lugar: a.lugar,
      estado: a.estado, coordinadorUsuarioId: a.coordinadorUsuarioId,
      beneficiariosObjetivo: a.beneficiariosObjetivo, objetivos: a.objetivos,
      presupuesto: { estimado, gastado: a.gastado, saldo: saldoDecimal(estimado, a.gastado) },
      creadoEn: a.creadoEn.toISOString(), actualizadoEn: a.actualizadoEn.toISOString() }
  }
}
