import { Injectable } from '@nestjs/common'
import { Clock, SessionRepository } from './ports/auth.ports'

@Injectable()
export class Logout {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly clock: Clock
  ) {}

  ejecutar(sessionId: string): Promise<void> {
    return this.sessions.revoke(sessionId, this.clock.now())
  }
}
