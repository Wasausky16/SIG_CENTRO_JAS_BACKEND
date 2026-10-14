import {
  type NewSession,
  type NewUser,
  SessionRepository,
  UserRepository
} from '../../src/modules/auth/application/ports/auth.ports'
import type { SessionRecord, UserRecord } from '../../src/modules/auth/domain/auth.domain'

// Adaptadores en memoria: permiten probar casos de uso y el flujo HTTP sin base de datos.
export class InMemoryUsers extends UserRepository {
  readonly items = new Map<string, UserRecord>()

  async findByEmail(email: string) {
    return [...this.items.values()].find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null
  }

  async findById(id: string) {
    return this.items.get(id) ?? null
  }

  async create(user: NewUser) {
    const record: UserRecord = {
      id: crypto.randomUUID(),
      stakeId: null,
      ...user,
      isActive: true,
      failedLoginAttempts: 0,
      lockedUntil: null,
      lastLoginAt: null
    }
    this.items.set(record.id, record)
    return record
  }

  async registerFailedLogin(id: string, attempts: number, lockedUntil: Date | null) {
    const user = this.items.get(id)
    if (user) Object.assign(user, { failedLoginAttempts: attempts, lockedUntil })
  }

  async registerSuccessfulLogin(id: string, at: Date) {
    const user = this.items.get(id)
    if (user) Object.assign(user, { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: at })
  }

  async updatePassword(id: string, passwordHash: string) {
    const user = this.items.get(id)
    if (user) Object.assign(user, { passwordHash, mustChangePassword: false })
  }

  async updateDisplayName(id: string, displayName: string) {
    const user = this.items.get(id)
    if (user) Object.assign(user, { displayName })
  }
}

export class InMemorySessions extends SessionRepository {
  readonly items = new Map<string, SessionRecord>()

  async create(session: NewSession) {
    const record: SessionRecord = {
      id: crypto.randomUUID(),
      userId: session.userId,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt,
      lastSeenAt: new Date(),
      revokedAt: null
    }
    this.items.set(record.id, record)
    return record
  }

  async findByTokenHash(tokenHash: string) {
    return [...this.items.values()].find((s) => s.tokenHash === tokenHash) ?? null
  }

  async touch(id: string, lastSeenAt: Date, expiresAt: Date) {
    const session = this.items.get(id)
    if (session) Object.assign(session, { lastSeenAt, expiresAt })
  }

  async revoke(id: string, at: Date) {
    const session = this.items.get(id)
    if (session && !session.revokedAt) session.revokedAt = at
  }

  async revokeAllForUser(userId: string, at: Date, exceptSessionId?: string) {
    for (const session of this.items.values()) {
      if (session.userId === userId && session.id !== exceptSessionId && !session.revokedAt) {
        session.revokedAt = at
      }
    }
  }

  async purgeInactive(before: Date) {
    let eliminadas = 0
    for (const [id, session] of this.items) {
      if (session.expiresAt < before || (session.revokedAt && session.revokedAt < before)) {
        this.items.delete(id)
        eliminadas++
      }
    }
    return eliminadas
  }
}
