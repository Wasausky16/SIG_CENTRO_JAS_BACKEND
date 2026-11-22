import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { EjecucionNoEncontrada } from '../domain/asistente'
import { AsistenteRepository, type RevisionEjecucion } from './ports/asistente.repository'

@Injectable()
export class RegistrarRevision {
  constructor(private readonly repo: AsistenteRepository, private readonly audit: AuditLog) {}

  /** Guarda qué hizo la persona con las propuestas: es la medida real de qué tan útil fue el asistente. */
  async ejecutar(ejecucionId: string, revision: RevisionEjecucion, usuarioId: string) {
    if (!await this.repo.registrarRevision(ejecucionId, usuarioId, revision)) throw new EjecucionNoEncontrada()
    await this.audit.record({ actorUserId: usuarioId, action: 'asistente.revision_registrada', entity: 'asistente', entityId: ejecucionId })
  }
}
