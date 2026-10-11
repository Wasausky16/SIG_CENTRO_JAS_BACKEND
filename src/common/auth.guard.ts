import { type CanActivate, Injectable, UnauthorizedException } from '@nestjs/common'

// Guardia "falla cerrado": hasta que exista el módulo de autenticación (Fase 2 del plan),
// todo endpoint protegido responde 401. Se reemplaza por la guardia real de sesión/roles.
@Injectable()
export class RequireAuthGuard implements CanActivate {
  canActivate(): boolean {
    throw new UnauthorizedException('Autenticación pendiente de implementar')
  }
}
