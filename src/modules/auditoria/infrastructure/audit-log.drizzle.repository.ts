import { Inject, Injectable } from '@nestjs/common'
import { and, count, desc, eq, gte, lte } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { auditLog } from '../../../database/schema'
import { type AuditEvent, type AuditFilter, AuditLogRepository } from '../application/ports/audit-log'

@Injectable()
export class AuditLogDrizzleRepository extends AuditLogRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async guardar(event: AuditEvent): Promise<void> {
    await this.db.insert(auditLog).values({
      actorUserId: event.actorUserId,
      action: event.action,
      entity: event.entity,
      entityId: event.entityId ?? null,
      metadata: event.metadata ?? {},
      ip: event.ip ?? null
    })
  }

  async listar(filter: AuditFilter) {
    const condicion = and(
      filter.actorId ? eq(auditLog.actorUserId, filter.actorId) : undefined,
      filter.accion ? eq(auditLog.action, filter.accion) : undefined,
      filter.entidad ? eq(auditLog.entity, filter.entidad) : undefined,
      filter.desde ? gte(auditLog.createdAt, filter.desde) : undefined,
      filter.hasta ? lte(auditLog.createdAt, filter.hasta) : undefined
    )
    const [items, [total]] = await Promise.all([
      this.db.select().from(auditLog).where(condicion)
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(filter.limit).offset((filter.page - 1) * filter.limit),
      this.db.select({ value: count() }).from(auditLog).where(condicion)
    ])
    return {
      items: items.map((item) => ({ ...item, metadata: item.metadata as { campos?: string[] } })),
      total: total.value
    }
  }
}
