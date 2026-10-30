import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AccessDeniedError } from '../../../common/domain-error'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { DocumentProtector } from '../../proteccion-datos/application/ports/document-protector'
import { calcularVencimiento, RecursoPrivacidadNoEncontrado, TransicionArcoInvalida,
  type TipoArco } from '../domain/privacidad'
import { type FiltroArco, PrivacidadRepository } from './ports/privacidad.repository'

@Injectable()
export class GestionarPrivacidad {
  constructor(private readonly repo: PrivacidadRepository, private readonly auditoria: AuditLog,
    private readonly dni: DocumentProtector) {}

  private async persona(id: string, scope: StakeScope) {
    const persona = await this.repo.persona(id, scope)
    if (!persona) throw new RecursoPrivacidadNoEncontrado()
    return persona
  }

  private auditar(actor: AuthUser, accion: string, entidad: string, id: string) {
    return this.auditoria.recordOrFail({ actorUserId: actor.id, action: accion, entity: entidad, entityId: id })
  }

  async consentimientos(personaId: string, actor: AuthUser, scope: StakeScope) {
    await this.persona(personaId, scope)
    await this.auditar(actor, 'privacidad.consentimientos.consultados', 'persona', personaId)
    return this.repo.consentimientos(personaId, scope)
  }

  async registrarConsentimiento(personaId: string, datos: { finalidad: string; versionTexto: string; canal: string },
    actor: AuthUser, scope: StakeScope) {
    await this.persona(personaId, scope)
    await this.auditar(actor, 'privacidad.consentimiento.registrado', 'persona', personaId)
    const registro = await this.repo.registrarConsentimiento({ personaId, ...datos, registradoPor: actor.id }, scope)
    if (!registro) throw new RecursoPrivacidadNoEncontrado()
    return registro
  }

  async revocarConsentimiento(id: string, actor: AuthUser, scope: StakeScope) {
    await this.auditar(actor, 'privacidad.consentimiento.revocado', 'consentimiento', id)
    const registro = await this.repo.revocarConsentimiento(id, scope)
    if (!registro) throw new RecursoPrivacidadNoEncontrado()
    return registro
  }

  async crearSolicitud(personaId: string, tipo: TipoArco, actor: AuthUser, scope: StakeScope) {
    await this.persona(personaId, scope)
    const recibidaEn = new Date()
    await this.auditar(actor, 'privacidad.solicitud.creada', 'persona', personaId)
    const solicitud = await this.repo.crearSolicitud({ personaId, tipo, recibidaEn,
      venceEn: calcularVencimiento(tipo, recibidaEn) }, scope)
    if (!solicitud) throw new RecursoPrivacidadNoEncontrado()
    return solicitud
  }

  async solicitudes(filtro: FiltroArco, actor: AuthUser, scope: StakeScope) {
    await this.auditar(actor, 'privacidad.solicitudes.consultadas', 'solicitud_arco', 'lista')
    return this.repo.solicitudes(filtro, scope)
  }

  async solicitud(id: string, actor: AuthUser, scope: StakeScope) {
    const solicitud = await this.repo.solicitud(id, scope)
    if (!solicitud) throw new RecursoPrivacidadNoEncontrado()
    await this.auditar(actor, 'privacidad.solicitud.consultada', 'solicitud_arco', id)
    return solicitud
  }

  async asignar(id: string, responsableId: string, actor: AuthUser, scope: StakeScope) {
    const actual = await this.solicitud(id, actor, scope)
    if (actual.estado !== 'recibida') throw new TransicionArcoInvalida()
    if (!await this.repo.responsableValido(responsableId)) throw new RecursoPrivacidadNoEncontrado()
    await this.auditar(actor, 'privacidad.solicitud.asignada', 'solicitud_arco', id)
    const resultado = await this.repo.asignar(id, responsableId, scope)
    if (!resultado) throw new RecursoPrivacidadNoEncontrado()
    return resultado
  }

  async finalizar(id: string, estado: 'resuelta' | 'rechazada', motivo: string,
    actor: AuthUser, scope: StakeScope) {
    const actual = await this.solicitud(id, actor, scope)
    if (actual.estado !== 'en_proceso') throw new TransicionArcoInvalida()
    const persona = await this.persona(actual.personaId, scope)
    if (scope.kind !== 'all' || !persona.estacaId) throw new AccessDeniedError()
    const anonimizar = estado === 'resuelta' && actual.tipo === 'cancelacion'
    await this.auditar(actor, estado === 'resuelta' ? 'privacidad.solicitud.resuelta' :
      'privacidad.solicitud.rechazada', 'solicitud_arco', id)
    const resultado = await this.repo.finalizar(id, estado, motivo, scope, anonimizar)
    if (!resultado) throw new TransicionArcoInvalida()
    return resultado
  }

  async acceso(id: string, actor: AuthUser, scope: StakeScope) {
    const solicitud = await this.repo.solicitud(id, scope)
    if (!solicitud || solicitud.tipo !== 'acceso' ||
      !['en_proceso', 'resuelta'].includes(solicitud.estado)) {
      throw new RecursoPrivacidadNoEncontrado()
    }
    const persona = await this.persona(solicitud.personaId, scope)
    await this.auditar(actor, 'privacidad.acceso.entregado', 'solicitud_arco', id)
    return { personaId: persona.id, nombreCompleto: persona.nombreCompleto,
      ...(persona.dniCifrado ? { dni: this.dni.mask(this.dni.decrypt(persona.dniCifrado, persona.tipoDocumento ?? undefined)) } : {}),
      ...(persona.telefono !== null ? { telefono: persona.telefono } : {}),
      ...(persona.correo !== null ? { correo: persona.correo } : {}),
      ...(persona.fechaNacimiento !== null ? { fechaNacimiento: persona.fechaNacimiento } : {}),
      ...(persona.direccion !== null ? { direccion: persona.direccion } : {}), estacaId: persona.estacaId }
  }
}
