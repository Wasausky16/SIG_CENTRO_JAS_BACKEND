import type { SessionRecord, UserRecord, UserRole } from '../../domain/auth.domain'

// Puertos del módulo: clases abstractas para usarlas como token de inyección de NestJS.

export interface NewUser {
  email: string
  displayName: string
  passwordHash: string
  role: UserRole
  mustChangePassword: boolean
}

export abstract class UserRepository {
  abstract findByEmail(email: string): Promise<UserRecord | null>
  abstract findById(id: string): Promise<UserRecord | null>
  abstract create(user: NewUser): Promise<UserRecord>
  abstract registerFailedLogin(id: string, attempts: number, lockedUntil: Date | null): Promise<void>
  abstract registerSuccessfulLogin(id: string, at: Date): Promise<void>
  abstract updatePassword(id: string, passwordHash: string): Promise<void>
  abstract updateDisplayName(id: string, displayName: string): Promise<void>
}

export interface NewSession {
  userId: string
  tokenHash: string
  expiresAt: Date
  ip: string | null
  userAgent: string | null
}

export abstract class SessionRepository {
  abstract create(session: NewSession): Promise<SessionRecord>
  abstract findByTokenHash(tokenHash: string): Promise<SessionRecord | null>
  abstract touch(id: string, lastSeenAt: Date, expiresAt: Date): Promise<void>
  abstract revoke(id: string, at: Date): Promise<void>
  // Revoca todas las sesiones del usuario (opcionalmente conservando una).
  abstract revokeAllForUser(userId: string, at: Date, exceptSessionId?: string): Promise<void>
  // Elimina las sesiones caducadas o revocadas antes de `before`; devuelve cuántas.
  abstract purgeInactive(before: Date): Promise<number>
}

export abstract class PasswordHasher {
  abstract hash(plain: string): Promise<string>
  abstract verify(plain: string, hash: string): Promise<boolean>
  // Gasta el mismo tiempo que una verificación real: evita enumerar correos por temporización.
  abstract verifyAgainstDummy(plain: string): Promise<void>
}

export abstract class SessionTokens {
  // `token` va en la cookie; en la BD solo se guarda `hash` (HMAC con secreto del servidor).
  abstract generate(): { token: string; hash: string }
  abstract hash(token: string): string
}

export abstract class Clock {
  abstract now(): Date
}

export abstract class AuthSettings {
  abstract readonly sessionTtlMs: number
}
