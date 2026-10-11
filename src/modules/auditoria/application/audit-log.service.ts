import { Injectable, Logger } from '@nestjs/common'
import { validarMetadata } from '../domain/audit-metadata'
import { AuditLog, type AuditEvent, type AuditFilter, AuditLogRepository } from './ports/audit-log'

@Injectable()
export class AuditLogService extends AuditLog {
  private readonly logger = new Logger(AuditLogService.name)

  constructor(private readonly repository: AuditLogRepository) { super() }

  async record(event: AuditEvent): Promise<void> {
    try {
      await this.recordOrFail(event)
    } catch (error) {
      const nombre = error instanceof Error ? error.name : 'Error'
      this.logger.error(`No se pudo registrar auditoría (${event.action}): ${nombre}`)
    }
  }

  async recordOrFail(event: AuditEvent): Promise<void> {
    validarMetadata(event.metadata)
    await this.repository.guardar({ ...event, metadata: event.metadata ?? {} })
  }

  listar(filter: AuditFilter) { return this.repository.listar(filter) }
}
