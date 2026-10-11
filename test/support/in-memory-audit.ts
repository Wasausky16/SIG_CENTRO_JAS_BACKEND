import {
  type AuditEntry, type AuditEvent, type AuditFilter, AuditLogRepository
} from '../../src/modules/auditoria/application/ports/audit-log'

export class InMemoryAuditRepository extends AuditLogRepository {
  readonly items: AuditEntry[] = []
  fallar = false

  async guardar(event: AuditEvent): Promise<void> {
    if (this.fallar) throw new Error('Fallo sintético')
    this.items.push({
      id: crypto.randomUUID(),
      actorUserId: event.actorUserId,
      action: event.action,
      entity: event.entity,
      entityId: event.entityId ?? null,
      metadata: event.metadata ?? {},
      ip: event.ip ?? null,
      createdAt: new Date()
    })
  }

  async listar(filter: AuditFilter) {
    const items = this.items.filter((item) =>
      (!filter.actorId || item.actorUserId === filter.actorId) &&
      (!filter.accion || item.action === filter.accion) &&
      (!filter.entidad || item.entity === filter.entidad) &&
      (!filter.desde || item.createdAt >= filter.desde) &&
      (!filter.hasta || item.createdAt <= filter.hasta))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    return { items: items.slice((filter.page - 1) * filter.limit, filter.page * filter.limit), total: items.length }
  }
}
