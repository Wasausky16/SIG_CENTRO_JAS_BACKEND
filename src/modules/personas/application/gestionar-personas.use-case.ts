import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { DocumentProtector } from '../../proteccion-datos/application/ports/document-protector'
import {
  CatalogoInvalido, DocumentoNoRegistrado, LimiteRevelacionesAlcanzado, type PerfilParticipante, type PerfilVoluntario,
  PersonaNoEncontrada, ReferenciaNoEncontrada, TerritorioInvalido, type Persona
} from '../domain/persona'
import { type CambiosPersona, type FiltroPersonas, PersonaRepository } from './ports/persona.repository'

export interface DatosPersona {
  nombreCompleto: string
  telefono?: string | null
  correo?: string | null
  fechaNacimiento?: string | null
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
    const perfiles = await this.personas.resumenPerfiles(resultado.items.map((p) => p.id))
    return {
      items: resultado.items.map((p) => {
        const r = perfiles.get(p.id)
        return { ...this.respuesta(p, actor), participante: r?.participante ?? null,
          voluntario: r?.voluntario ?? null, asistencias: r?.asistencias ?? 0 }
      }),
      total: resultado.total, page: filtro.page, limit: filtro.limit
    }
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
    if (!persona.dniCifrado) throw new DocumentoNoRegistrado()
    const desde = new Date(Date.now() - 60 * 60 * 1000)
    const revelaciones = await this.auditLog.listar({
      actorId: actor.id, accion: 'persona.documento.revelado', desde, page: 1, limit: 1
    })
    if (revelaciones.total >= 30) throw new LimiteRevelacionesAlcanzado()
    await this.auditLog.recordOrFail({
      actorUserId: actor.id, action: 'persona.documento.revelado', entity: 'persona', entityId: id,
      metadata: { motivo }, ip
    })
    return { documento: this.dni.decrypt(persona.dniCifrado, persona.tipoDocumento ?? undefined),
      tipoDocumento: persona.tipoDocumento! }
  }

  async crear(datos: DatosPersona, actor: AuthUser, scope: StakeScope) {
    this.exigirEscritura(scope, datos.estacaId)
    await this.validarTerritorio(datos.estacaId, datos.barrioId ?? null)
    const persona = await this.personas.crear({
      nombreCompleto: datos.nombreCompleto.trim(),
      telefono: datos.telefono ?? null, correo: datos.correo ?? null,
      fechaNacimiento: datos.fechaNacimiento ?? null,
      fotoClave: datos.fotoClave ?? null, contactoEmergenciaNombre: datos.contactoEmergenciaNombre ?? null,
      contactoEmergenciaTelefono: datos.contactoEmergenciaTelefono ?? null,
      estacaId: datos.estacaId, barrioId: datos.barrioId ?? null, notas: datos.notas ?? null, creadoPor: actor.id
    })
    await this.auditLog.record({ actorUserId: actor.id, action: 'persona.creada', entity: 'persona', entityId: persona.id })
    const posiblesDuplicados = (await this.personas.buscarPosiblesDuplicados({ nombreCompleto: persona.nombreCompleto,
      fechaNacimiento: persona.fechaNacimiento, telefono: persona.telefono }, scope)).filter((d) => d.id !== persona.id)
    return { ...this.respuesta(persona, actor), posiblesDuplicados }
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
    for (const clave of ['telefono', 'correo', 'fechaNacimiento', 'fotoClave',
      'contactoEmergenciaNombre', 'contactoEmergenciaTelefono', 'notas'] as const) {
      if (datos[clave] !== undefined) cambios[clave] = datos[clave]
    }
    if (datos.estacaId !== undefined) cambios.estacaId = estacaId
    if (datos.barrioId !== undefined || datos.estacaId !== undefined) cambios.barrioId = barrioId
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
    if (datos.areaId && !await this.personas.areaValida(datos.areaId)) throw new CatalogoInvalido()
    const hoy = new Date().toISOString().slice(0, 10)
    const actual = await this.personas.voluntario(id)
    // Pasar a Activo a mano a quien figura Inactivo (marcado o por 60 días sin actividad) reinicia el plazo.
    const reactiva = datos.estado === 'Activo' && actual?.estado === 'Inactivo'
    return this.personas.guardarVoluntario(id, { ...datos, ingresoEn: datos.ingresoEn ?? actual?.ingresoEn ?? hoy },
      reactiva ? hoy : undefined)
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
      dni: persona.dniCifrado ? this.dni.mask(this.dni.decrypt(persona.dniCifrado, persona.tipoDocumento ?? undefined)) : null,
      telefono: contacto ? persona.telefono : ocultar(persona.telefono),
      correo: contacto ? persona.correo : ocultar(persona.correo),
      fechaNacimiento: persona.fechaNacimiento,
      fotoClave: contacto ? persona.fotoClave : null,
      contactoEmergenciaNombre: contacto ? persona.contactoEmergenciaNombre : null,
      contactoEmergenciaTelefono: contacto ? persona.contactoEmergenciaTelefono : ocultar(persona.contactoEmergenciaTelefono),
      estacaId: persona.estacaId, barrioId: persona.barrioId,
      notas: contacto ? persona.notas : null, activo: persona.activo,
      creadoEn: persona.creadoEn.toISOString(), actualizadoEn: persona.actualizadoEn.toISOString()
    }
  }
}
