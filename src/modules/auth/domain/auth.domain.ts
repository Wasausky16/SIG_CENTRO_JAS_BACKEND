import { DomainError } from '../../../common/domain-error'

// Roles del sistema (orden = de mayor a menor alcance). Fuente única: también define el enum de la BD.
export const USER_ROLES = [
  'admin',
  'presidenta',
  'secretaria',
  'direccion',
  'coordinador',
  'voluntario',
  'lectura'
] as const
export type UserRole = (typeof USER_ROLES)[number]

// Política de bloqueo de cuenta frente a fuerza bruta (OWASP A07).
export const MAX_FAILED_LOGIN_ATTEMPTS = 5
export const LOCK_DURATION_MS = 15 * 60 * 1000

// Política de contraseñas (OWASP ASVS V2.1): longitud mínima; sin reglas de composición arbitrarias.
export const PASSWORD_MIN_LENGTH = 12
export const PASSWORD_MAX_LENGTH = 128

export interface UserRecord {
  id: string
  email: string
  displayName: string
  passwordHash: string
  role: UserRole
  isActive: boolean
  mustChangePassword: boolean
  failedLoginAttempts: number
  lockedUntil: Date | null
  lastLoginAt: Date | null
}

// Lo único que el resto del sistema ve de un usuario autenticado (nunca el hash).
export interface AuthUser {
  id: string
  email: string
  displayName: string
  role: UserRole
  mustChangePassword: boolean
}

export interface SessionRecord {
  id: string
  userId: string
  tokenHash: string
  expiresAt: Date
  lastSeenAt: Date
  revokedAt: Date | null
}

export function toAuthUser(user: UserRecord): AuthUser {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    mustChangePassword: user.mustChangePassword
  }
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase()

// Mensaje único para cualquier fallo de login: no revela si el correo existe, está bloqueado o inactivo.
export class InvalidCredentialsError extends DomainError {
  constructor() {
    super('Credenciales inválidas')
  }
}

export class WrongCurrentPasswordError extends DomainError {
  constructor() {
    super('La contraseña actual es incorrecta')
  }
}

export class PasswordReusedError extends DomainError {
  constructor() {
    super('La nueva contraseña debe ser distinta de la actual')
  }
}
