import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { DocumentProtector, type TipoDocumento } from '../../proteccion-datos/application/ports/document-protector'
import {
  CatalogoInvalido, LimiteRevelacionesAlcanzado, type Cargo, type PerfilParticipante, type PerfilVoluntario,
  PersonaDuplicada, PersonaNoEncontrada, ReferenciaNoEncontrada, TerritorioInvalido, type Persona
} from '../domain/persona'
import { type CambiosPersona, type FiltroPersonas, PersonaRepository } from './ports/persona.repository'

export interface DatosPersona {
  nombreCompleto: string
  dni: string
  tipoDocumento?: TipoDocumento
  telefono?: string | null
  correo?: string | null
  fechaNacimiento?: string | null
  direccion?: string | null
  fotoClave?: string | null
  contactoEmergenciaNombre?: string | null
  contactoEmergenciaTelefono?: string | null
  estacaId: string
  barrioId?: string | null
  notas?: string | null
}

@Injectable()
export class GestionarPersonas {
  constructor(private readonly personas: PersonaRepository, private readonly dni: DocumentProtector,
    private readonly auditLog: AuditLog) {}

  async listar(actor: AuthUser, scope: StakeScope, filtro: Omit<FiltroPersonas, 'qNombre' | 'qIndices' | 'personId'> & { q?: string }) {
    const personId = actor.role === 'voluntario' ? await this.personas.personaDeUsuario(actor.id) : undefined
    if (actor.role === 'voluntario' && !personId) {
      return { items: [], total: 0, page: filtro.page, limit: filtro.limit }
    }
    const q = filtro.q?.trim()
    const tipos = q ? this.dni.tiposPosibles(q) : []
    const resultado = await this.personas.listar({
      ...filtro, personId: personId ?? undefined,
      ...(q && (tipos.length ? { qIndices: tipos.map((t) => this.dni.blindIndex(q, t)) } : { qNombre: q }))
    }, scope)
    return { items: resultado.items.map((p) => this.respuesta(p, actor)), total: resultado.total,
      page: filtro.page, limit: filtro.limit }
  }

  async obtener(id: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.buscarVisible(id, actor, scope)
    const [participante, voluntario, cargos] = await Promise.all([
      this.personas.participante(id), this.personas.voluntario(id), this.personas.cargos(id)
    ])
    return { ...this.respuesta(persona, actor), participante, voluntario, cargos }
  }

  async revelarDocumento(id: string, motivo: string, ip: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.buscarVisible(id, actor, scope)
    const desde = new Date(Date.now() - 60 * 60 * 1000)
    const revelaciones = await this.auditLog.listar({
      actorId: actor.id, accion: 'persona.documento.revelado', desde, page: 1, limit: 1
    })
    if (revelaciones.total >= 30) throw new LimiteRevelacionesAlcanzado()
    await this.auditLog.recordOrFail({
      actorUserId: actor.id, action: 'persona.documento.revelado', entity: 'persona', entityId: id,
      metadata: { motivo }, ip
    })
    return { documento: this.dni.decrypt(persona.dniCifrado, persona.tipoDocumento),
      tipoDocumento: persona.tipoDocumento }
  }

  async crear(datos: DatosPersona, actor: AuthUser, scope: StakeScope) {
    this.exigirEscritura(scope, datos.estacaId)
    await this.validarTerritorio(datos.estacaId, datos.barrioId ?? null)
    const tipo = datos.tipoDocumento ?? 'DNI'
    const indice = this.dni.blindIndex(datos.dni, tipo)
    if (await this.personas.buscarPorIndice(indice)) throw new PersonaDuplicada()
    const persona = await this.personas.crear({
      nombreCompleto: datos.nombreCompleto.trim(), tipoDocumento: tipo,
      dniCifrado: this.dni.encrypt(datos.dni, tipo), dniIndice: indice,
      telefono: datos.telefono ?? null, correo: datos.correo ?? null,
      fechaNacimiento: datos.fechaNacimiento ?? null, direccion: datos.direccion ?? null,
      fotoClave: datos.fotoClave ?? null, contactoEmergenciaNombre: datos.contactoEmergenciaNombre ?? null,
      contactoEmergenciaTelefono: datos.contactoEmergenciaTelefono ?? null,
      estacaId: datos.estacaId, barrioId: datos.barrioId ?? null, notas: datos.notas ?? null, creadoPor: actor.id
    })
    await this.auditLog.record({ actorUserId: actor.id, action: 'persona.creada', entity: 'persona', entityId: persona.id })
    return this.respuesta(persona, actor)
  }

  async editar(id: string, datos: Partial<DatosPersona>, actor: AuthUser, scope: StakeScope) {
    const actual = await this.buscarVisible(id, actor, scope)
    this.exigirEscritura(scope, actual.estacaId)
    const estacaId = datos.estacaId ?? actual.estacaId
    this.exigirEscritura(scope, estacaId)
    const barrioId = datos.barrioId !== undefined ? datos.barrioId :
      datos.estacaId && datos.estacaId !== actual.estacaId ? null : actual.barrioId
    await this.validarTerritorio(estacaId, barrioId)
    const cambios: CambiosPersona = {}
    if (datos.nombreCompleto !== undefined) cambios.nombreCompleto = datos.nombreCompleto.trim()
    for (const clave of ['telefono', 'correo', 'fechaNacimiento', 'direccion', 'fotoClave',
      'contactoEmergenciaNombre', 'contactoEmergenciaTelefono', 'notas'] as const) {
      if (datos[clave] !== undefined) cambios[clave] = datos[clave]
    }
    if (datos.estacaId !== undefined) cambios.estacaId = estacaId
    if (datos.barrioId !== undefined || datos.estacaId !== undefined) cambios.barrioId = barrioId
    if (datos.dni !== undefined || datos.tipoDocumento !== undefined) {
      // Si solo cambia el tipo se revalida el número actual contra el formato nuevo.
      const tipo = datos.tipoDocumento ?? actual.tipoDocumento
      const numero = datos.dni ?? this.dni.decrypt(actual.dniCifrado, actual.tipoDocumento)
      const indice = this.dni.blindIndex(numero, tipo)
      const otra = await this.personas.buscarPorIndice(indice)
      if (otra && otra.id !== id) throw new PersonaDuplicada()
      cambios.tipoDocumento = tipo
      cambios.dniIndice = indice
      cambios.dniCifrado = this.dni.encrypt(numero, tipo)
    }
    const editada = await this.personas.editar(id, cambios, scope)
    if (!editada) throw new PersonaNoEncontrada()
    await this.auditLog.record({ actorUserId: actor.id, action: 'persona.editada', entity: 'persona', entityId: id,
      metadata: { campos: Object.keys(datos) } })
    return this.respuesta(editada, actor)
  }

  async desactivar(id: string, actor: AuthUser, scope: StakeScope) {
    const actual = await this.buscarVisible(id, actor, scope)
    this.exigirEscritura(scope, actual.estacaId)
    const editada = await this.personas.editar(id, { activo: false }, scope)
    if (!editada) throw new PersonaNoEncontrada()
    await this.auditLog.record({ actorUserId: actor.id, action: 'persona.desactivada', entity: 'persona', entityId: id })
    return this.respuesta(editada, actor)
  }

  async guardarParticipante(id: string, datos: PerfilParticipante, actor: AuthUser, scope: StakeScope) {
    await this.verificarEdicion(id, actor, scope)
    return this.personas.guardarParticipante(id, datos)
  }

  async quitarParticipante(id: string, actor: AuthUser, scope: StakeScope) {
    await this.verificarEdicion(id, actor, scope)
    if (!await this.personas.participante(id)) throw new ReferenciaNoEncontrada()
    await this.personas.quitarParticipante(id)
  }

  async guardarVoluntario(id: string, datos: PerfilVoluntario, actor: AuthUser, scope: StakeScope) {
    await this.verificarEdicion(id, actor, scope)
    if (datos.areaId && !await this.personas.catalogoValido(datos.areaId, 'volunteer_area')) {
      throw new CatalogoInvalido()
    }
    if (datos.rolId && !await this.personas.catalogoValido(datos.rolId, 'volunteer_role')) {
      throw new CatalogoInvalido()
    }
    return this.personas.guardarVoluntario(id, datos)
  }

  async agregarCargo(id: string, datos: Omit<Cargo, 'id'>, actor: AuthUser, scope: StakeScope) {
    const persona = await this.verificarEdicion(id, actor, scope)
    if (!await this.personas.cargoValido(datos.positionId)) throw new ReferenciaNoEncontrada()
    if (datos.estacaId && datos.estacaId !== persona.estacaId) throw new TerritorioInvalido()
    if (datos.barrioId && !await this.personas.barrioValido(datos.barrioId, persona.estacaId)) {
      throw new TerritorioInvalido()
    }
    if (!canWriteStake(scope, datos.estacaId)) throw new AccessDeniedError()
    return this.personas.agregarCargo(id, datos, actor.id)
  }

  private async validarTerritorio(estacaId: string, barrioId: string | null) {
    if (!await this.personas.estacaActiva(estacaId) ||
      (barrioId && !await this.personas.barrioValido(barrioId, estacaId))) throw new TerritorioInvalido()
  }

  private async buscarVisible(id: string, actor: AuthUser, scope: StakeScope): Promise<Persona> {
    const persona = await this.personas.buscar(id, scope)
    if (!persona) throw new PersonaNoEncontrada()
    if (actor.role === 'voluntario' && await this.personas.personaDeUsuario(actor.id) !== id) {
      throw new PersonaNoEncontrada()
    }
    return persona
  }

  private async verificarEdicion(id: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.buscarVisible(id, actor, scope)
    this.exigirEscritura(scope, persona.estacaId)
    return persona
  }

  private exigirEscritura(scope: StakeScope, estacaId: string) {
    if (!canWriteStake(scope, estacaId)) throw new AccessDeniedError()
  }

  private respuesta(persona: Persona, actor: AuthUser) {
    const contacto = actor.role !== 'lectura'
    const ocultar = (valor: string | null) => valor ? '****' : null
    return {
      id: persona.id, nombreCompleto: persona.nombreCompleto,
      tipoDocumento: persona.tipoDocumento,
      dni: this.dni.mask(this.dni.decrypt(persona.dniCifrado, persona.tipoDocumento)),
      telefono: contacto ? persona.telefono : ocultar(persona.telefono),
      correo: contacto ? persona.correo : ocultar(persona.correo),
      fechaNacimiento: persona.fechaNacimiento,
      direccion: contacto ? persona.direccion : null,
      fotoClave: contacto ? persona.fotoClave : null,
      contactoEmergenciaNombre: contacto ? persona.contactoEmergenciaNombre : null,
      contactoEmergenciaTelefono: contacto ? persona.contactoEmergenciaTelefono : ocultar(persona.contactoEmergenciaTelefono),
      estacaId: persona.estacaId, barrioId: persona.barrioId,
      notas: contacto ? persona.notas : null, activo: persona.activo,
      creadoEn: persona.creadoEn.toISOString(), actualizadoEn: persona.actualizadoEn.toISOString()
    }
  }
}
