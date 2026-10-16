import { applyDecorators, createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common'
import { ApiExtension } from '@nestjs/swagger'
import { type AuthUser, type StakeScope, scopeOf, type UserRole } from '../domain/auth.domain'

// Formas mínimas de petición/respuesta de Fastify: la capa HTTP no depende de los tipos del servidor.
export interface HttpRequest {
  method: string
  ip?: string
  headers: Record<string, string | string[] | undefined>
  cookies?: Record<string, string | undefined>
  auth?: { user: AuthUser; sessionId: string }
}

export interface HttpReply {
  setCookie(name: string, value: string, options: Record<string, unknown>): unknown
  clearCookie(name: string, options: Record<string, unknown>): unknown
}

// Configuración de la cookie de sesión (en producción usa el prefijo __Host-, que exige Secure y path=/).
export abstract class SessionCookie {
  abstract readonly name: string
  abstract readonly secure: boolean
}

export const IS_PUBLIC = 'auth:public'
export const ROLES_KEY = 'auth:roles'
export const ALLOW_PENDING_PASSWORD = 'auth:allow-pending-password'

// Todo endpoint exige sesión salvo que se marque @Public() (falla cerrado).
export const Public = () => SetMetadata(IS_PUBLIC, true)

// Rutas que un usuario con contraseña temporal SÍ puede usar (ver sesión, cambiarla, salir).
export const AllowPendingPassword = () => SetMetadata(ALLOW_PENDING_PASSWORD, true)

// Restringe a roles concretos. Sin @Roles basta con estar autenticado.
// Los mismos roles se publican en el contrato OpenAPI como `x-roles`, para que los clientes (el frontend)
// verifiquen sus permisos contra lo que el backend realmente aplica en lugar de copiarlo a mano.
export const Roles = (...roles: UserRole[]) =>
  applyDecorators(SetMetadata(ROLES_KEY, roles), ApiExtension('x-roles', roles))

export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): AuthUser => {
  const request = context.switchToHttp().getRequest<HttpRequest>()
  if (!request.auth) throw new Error('CurrentUser usado en una ruta pública')
  return request.auth.user
})

export const CurrentSessionId = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const request = context.switchToHttp().getRequest<HttpRequest>()
  if (!request.auth) throw new Error('CurrentSessionId usado en una ruta pública')
  return request.auth.sessionId
})

// Alcance por Estaca del usuario autenticado. Todo repositorio con datos por Estaca debe recibirlo.
export const CurrentScope = createParamDecorator((_: unknown, context: ExecutionContext): StakeScope => {
  const request = context.switchToHttp().getRequest<HttpRequest>()
  if (!request.auth) throw new Error('CurrentScope usado en una ruta pública')
  return scopeOf(request.auth.user)
})
