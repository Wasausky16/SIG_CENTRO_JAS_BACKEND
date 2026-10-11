export interface AuditEvent {
  actorUserId: string | null
  action: string
  entity: string
  entityId?: string | null
  metadata?: { campos?: string[]; motivo?: string }
  ip?: string | null
}

export interface AuditEntry extends Required<Omit<AuditEvent, 'metadata'>> {
  id: string
  metadata: { campos?: string[]; motivo?: string }
  createdAt: Date
}

export interface AuditFilter {
  actorId?: string
  accion?: string
  entidad?: string
  desde?: Date
  hasta?: Date
  page: number
  limit: number
}

export abstract class AuditLog {
  abstract record(event: AuditEvent): Promise<void>
  abstract recordOrFail(event: AuditEvent): Promise<void>
  abstract listar(filter: AuditFilter): Promise<{ items: AuditEntry[]; total: number }>
}

export abstract class AuditLogRepository {
  abstract guardar(event: AuditEvent): Promise<void>
  abstract listar(filter: AuditFilter): Promise<{ items: AuditEntry[]; total: number }>
}
