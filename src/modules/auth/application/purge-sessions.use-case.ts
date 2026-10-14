import { Injectable } from '@nestjs/common'
import { Clock, SessionRepository } from './ports/auth.ports'

// Las sesiones caducadas o revocadas se conservan un día (soporte) y luego se eliminan:
// el rastro permanente de accesos vive en `audit_log`, no en esta tabla.
export const SESSION_RETENTION_MS = 24 * 60 * 60 * 1000

@Injectable()
export class PurgeSessions {
  constructor(private readonly sessions: SessionRepository, private readonly clock: Clock) {}

  execute(): Promise<number> {
    return this.sessions.purgeInactive(new Date(this.clock.now().getTime() - SESSION_RETENTION_MS))
  }
}
