import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { Clock, SessionRepository } from './ports/auth.ports'

@Injectable()
export class Logout {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock,
    private readonly auditLog: AuditLog
  ) {}

  async ejecutar(sessionId: string, actorUserId: string): Promise<void> {
    await this.sessions.revoke(sessionId, this.clock.now())
    await this.auditLog.record({ actorUserId, action: 'auth.logout', entity: 'auth' })
  }
}
