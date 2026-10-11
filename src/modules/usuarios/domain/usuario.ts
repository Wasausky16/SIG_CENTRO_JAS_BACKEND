import { DomainError } from '../../../common/domain-error'
import { USER_ROLES, type UserRole } from '../../auth/domain/auth.domain'

// Una sola lista de roles para todo el sistema (orden = de mayor a menor alcance).
export const ROLES_USUARIO = USER_ROLES
export type RolUsuario = UserRole

export interface Usuario {
  id: string
  email: string
  displayName: string
  role: RolUsuario
  isActive: boolean
  mustChangePassword: boolean
  createdAt: Date
  updatedAt: Date
}

export const normalizarCorreo = (email: string) => email.trim().toLowerCase()
export const puedeAsignarRol = (actor: RolUsuario, nuevo: RolUsuario) =>
  ROLES_USUARIO.indexOf(actor) <= ROLES_USUARIO.indexOf(nuevo) &&
  (nuevo !== 'admin' || actor === 'admin')

export class UsuarioNoEncontrado extends Error {
  constructor() { super('Usuario no encontrado') }
}

export class AccionNoPermitida extends Error {
  constructor(message: string) { super(message) }
}

export class CorreoDuplicado extends DomainError {
  constructor() { super('El correo ya está registrado') }
}

export class UltimoAdminActivo extends DomainError {
  constructor() { super('No se puede desactivar ni degradar al último admin activo') }
}
