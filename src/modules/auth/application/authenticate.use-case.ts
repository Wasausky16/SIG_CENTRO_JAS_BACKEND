import { Injectable } from '@nestjs/common'
import { type AuthUser, toAuthUser } from '../domain/auth.domain'
import {
  AuthSettings,
  Clock,
  SessionRepository,
  SessionTokens,
  UserRepository
} from './ports/auth.ports'

export interface Authenticated {
  user: AuthUser
  sessionId: string
}

// Valida la cookie de sesión en CADA petición: el rol y el estado activo se leen de la BD,
// así desactivar a un usuario o cambiarle el rol surte efecto de inmediato (no hay "rol en la cookie").
@Injectable()
export class Authenticate {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
    private readonly settings: AuthSettings
  ) {}

  async ejecutar(token: string): Promise<Authenticated | null> {
    const now = this.clock.now()
    const session = await this.sessions.findByTokenHash(this.tokens.hash(token))
    if (!session || session.revokedAt || session.expiresAt <= now) return null

    const user = await this.users.findById(session.userId)
    if (!user || !user.isActive) return null

    // Sesión deslizante: se renueva cuando queda menos de la mitad de su vida.
    if (session.expiresAt.getTime() - now.getTime() < this.settings.sessionTtlMs / 2) {
      await this.sessions.touch(session.id, now, new Date(now.getTime() + this.settings.sessionTtlMs))
    }

    return { user: toAuthUser(user), sessionId: session.id }
  }
}
