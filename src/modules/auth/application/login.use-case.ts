import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import {
  type AuthUser,
  InvalidCredentialsError,
  LOCK_DURATION_MS,
  MAX_FAILED_LOGIN_ATTEMPTS,
  normalizeEmail,
  toAuthUser
} from '../domain/auth.domain'
import {
  AuthSettings,
  Clock,
  PasswordHasher,
  SessionRepository,
  SessionTokens,
  UserRepository
} from './ports/auth.ports'

export interface LoginInput {
  email: string
  password: string
  ip: string | null
  userAgent: string | null
}

export interface LoginResult {
  token: string
  expiresAt: Date
  user: AuthUser
}

@Injectable()
export class Login {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: SessionTokens,
    private readonly clock: Clock,
    private readonly settings: AuthSettings,
    private readonly auditLog: AuditLog
  ) {}

  async ejecutar(input: LoginInput): Promise<LoginResult> {
    const now = this.clock.now()
    const user = await this.users.findByEmail(normalizeEmail(input.email))

    // Cuenta inexistente, inactiva o bloqueada: mismo costo y mismo error que una clave incorrecta.
    if (!user || !user.isActive || (user.lockedUntil && user.lockedUntil > now)) {
      await this.hasher.verifyAgainstDummy(input.password)
      await this.auditLog.record({ actorUserId: null, action: 'auth.login.failed', entity: 'auth', ip: input.ip })
      throw new InvalidCredentialsError()
    }

    const valid = await this.hasher.verify(input.password, user.passwordHash)
    if (!valid) {
      const attempts = user.failedLoginAttempts + 1
      const lock = attempts >= MAX_FAILED_LOGIN_ATTEMPTS
      await this.users.registerFailedLogin(
        user.id,
        lock ? 0 : attempts,
        lock ? new Date(now.getTime() + LOCK_DURATION_MS) : null
      )
      await this.auditLog.record({ actorUserId: null, action: 'auth.login.failed', entity: 'auth', ip: input.ip })
      throw new InvalidCredentialsError()
    }

    await this.users.registerSuccessfulLogin(user.id, now)
    const { token, hash } = this.tokens.generate()
    const expiresAt = new Date(now.getTime() + this.settings.sessionTtlMs)
    await this.sessions.create({
      userId: user.id,
      tokenHash: hash,
      expiresAt,
      ip: input.ip,
      userAgent: input.userAgent
    })

    await this.auditLog.record({ actorUserId: user.id, action: 'auth.login.success', entity: 'auth', ip: input.ip })

    return { token, expiresAt, user: toAuthUser(user) }
  }
}
