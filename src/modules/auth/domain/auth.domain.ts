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

// Alcance por Estaca: los roles de Centro ven todas las Estacas; los demás, solo la suya.
export const CENTER_ROLES: readonly UserRole[] = ['admin', 'presidenta', 'secretaria', 'direccion']
export const STAKE_ROLES: readonly UserRole[] = ['coordinador', 'voluntario', 'lectura']
export const isStakeRole = (role: UserRole) => STAKE_ROLES.includes(role)

// 'none' = rol de Estaca sin Estaca asignada: falla cerrado (no ve nada).
export type StakeScope =
  | { kind: 'all' }
  | { kind: 'stake'; stakeId: string }
  | { kind: 'none' }

export function scopeOf(user: { role: UserRole; stakeId: string | null }): StakeScope {
  if (!isStakeRole(user.role)) return { kind: 'all' }
  return user.stakeId ? { kind: 'stake', stakeId: user.stakeId } : { kind: 'none' }
}

// Lectura: los datos del Centro (stakeId nulo) los puede leer cualquiera con alcance.
export function canReadStake(scope: StakeScope, stakeId: string | null): boolean {
  if (scope.kind === 'all') return true
  if (scope.kind === 'none') return false
  return stakeId === null || stakeId === scope.stakeId
}

// Escritura: solo en su propia Estaca; los datos del Centro los escriben solo roles de Centro.
export function canWriteStake(scope: StakeScope, stakeId: string | null): boolean {
  if (scope.kind === 'all') return true
  if (scope.kind === 'none') return false
  return stakeId !== null && stakeId === scope.stakeId
}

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
  stakeId: string | null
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
  stakeId: string | null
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
    stakeId: user.stakeId,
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
