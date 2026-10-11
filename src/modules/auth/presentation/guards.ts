import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException
} from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { ENV } from '../../../config/config.module'
import type { Env } from '../../../config/env'
import { Authenticate } from '../application/authenticate.use-case'
import type { UserRole } from '../domain/auth.domain'
import { ALLOW_PENDING_PASSWORD, type HttpRequest, IS_PUBLIC, ROLES_KEY, SessionCookie } from './http'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

// Defensa CSRF adicional a SameSite=Lax: una petición que cambia datos y trae un Origin ajeno se rechaza.
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env) {}

  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<HttpRequest>()
    if (SAFE_METHODS.has(request.method)) return true
    const origin = request.headers.origin
    if (typeof origin === 'string' && !this.env.CORS_ORIGINS.includes(origin)) {
      throw new ForbiddenException('Origen no permitido')
    }
    return true
  }
}

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly authenticate: Authenticate,
    private readonly cookie: SessionCookie
  ) {}

  async canActivate(context: ExecutionContext) {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [
      context.getHandler(),
      context.getClass()
    ])
    if (isPublic) return true

    const request = context.switchToHttp().getRequest<HttpRequest>()
    const token = request.cookies?.[this.cookie.name]
    if (!token) throw new UnauthorizedException('Sesión requerida')

    const authenticated = await this.authenticate.ejecutar(token)
    if (!authenticated) throw new UnauthorizedException('Sesión inválida o expirada')

    // Contraseña temporal: solo puede ver su sesión, cambiarla o salir; todo lo demás queda bloqueado.
    const allowedWhilePending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD, [
      context.getHandler(),
      context.getClass()
    ])
    if (authenticated.user.mustChangePassword && !allowedWhilePending) {
      throw new ForbiddenException('Debes cambiar tu contraseña temporal antes de continuar')
    }

    request.auth = authenticated
    return true
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass()
    ])
    if (!roles || roles.length === 0) return true

    const user = context.switchToHttp().getRequest<HttpRequest>().auth?.user
    if (!user || !roles.includes(user.role)) throw new ForbiddenException('Rol no autorizado')
    return true
  }
}
