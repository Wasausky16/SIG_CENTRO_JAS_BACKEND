import { BadGatewayException, Controller, Get, Header, HttpCode, Inject, Post, Query, Res,
  ServiceUnavailableException } from '@nestjs/common'
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarGoogle } from '../application/gestionar-google.use-case'
import { EstadoOAuthInvalido, IntegracionNoConfigurada, ProveedorExternoError } from '../domain/integracion'

export const FRONTEND_URL = Symbol('FRONTEND_URL')

const CENTRO = ['admin', 'presidenta', 'secretaria', 'direccion'] as const
const STAFF = [...CENTRO, 'coordinador'] as const

class GoogleEstadoDto extends createZodDto(z.object({
  configurada: z.boolean(), conectada: z.boolean(), correo: z.string(), calendarioId: z.string()
})) {}
class GoogleAutorizarDto extends createZodDto(z.object({ url: z.string() })) {}
class GoogleResultadoDto extends createZodDto(z.object({
  creados: z.number().int(), actualizados: z.number().int(), fallidos: z.number().int(), total: z.number().int()
})) {}
class GoogleCallbackQueryDto extends createZodDto(z.object({
  code: z.string().min(1).max(2048).optional(), state: z.string().min(1).max(2048).optional(),
  error: z.string().max(100).optional()
})) {}

interface RedirectReply { redirect(url: string, statusCode?: number): unknown }

// Nest ya fijó 200 para la ruta: sin el código explícito la respuesta lleva Location pero estado 200 y el navegador no navega.
const REDIRECCION = 302

@ApiTags('integraciones')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no permitido' })
@ApiBadRequestResponse({ description: 'Entrada inválida' })
@Controller('integraciones/google')
export class GoogleController {
  constructor(private readonly gestionar: GestionarGoogle, @Inject(FRONTEND_URL) private readonly frontend: string) {}

  @Get('config')
  @Roles(...CENTRO)
  @ApiOkResponse({ type: GoogleEstadoDto })
  estado() { return this.gestionar.estado() }

  // Devuelve la URL de consentimiento; el frontend navega a ella (una redirección 302 no lleva la cookie por fetch).
  @Post('autorizar')
  @HttpCode(200)
  @Roles(...CENTRO)
  @ApiOkResponse({ type: GoogleAutorizarDto })
  autorizar(@CurrentUser() actor: AuthUser) {
    return this.resolver(async () => this.gestionar.autorizar(actor.id))
  }

  // Google vuelve aquí con la cookie de sesión (SameSite=Lax) y el state firmado para este usuario.
  @Get('callback')
  @Roles(...CENTRO)
  async callback(@Query() q: GoogleCallbackQueryDto, @CurrentUser() actor: AuthUser, @Res() reply: RedirectReply) {
    const destino = (clave: string, valor: string) =>
      `${this.frontend}/integraciones?${new URLSearchParams({ [clave]: valor }).toString()}`
    if (q.error || !q.code || !q.state) return reply.redirect(destino('google_error', q.error ? 'denegado' : 'solicitud'), REDIRECCION)
    try {
      await this.gestionar.completar(q.code, q.state, actor.id)
      return reply.redirect(destino('conectado', 'ok'), REDIRECCION)
    } catch (error) {
      if (error instanceof EstadoOAuthInvalido) return reply.redirect(destino('google_error', 'estado'), REDIRECCION)
      return reply.redirect(destino('google_error', 'proveedor'), REDIRECCION)
    }
  }

  @Post('desconectar')
  @HttpCode(204)
  @Roles(...CENTRO)
  async desconectar(@CurrentUser() actor: AuthUser) { await this.gestionar.desconectar(actor.id) }

  @Post('sincronizar')
  @HttpCode(200)
  @Roles(...CENTRO)
  @ApiOkResponse({ type: GoogleResultadoDto })
  sincronizar(@CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.sincronizar(scope, actor.id))
  }

  @Get('calendario.ics')
  @Roles(...STAFF)
  @Header('Content-Type', 'text/calendar; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="calendario-sig-jas.ics"')
  @ApiOkResponse({ description: 'Calendario iCalendar limitado al alcance del usuario' })
  calendario(@CurrentScope() scope: StakeScope) { return this.gestionar.calendarioIcs(scope) }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof IntegracionNoConfigurada) throw new ServiceUnavailableException(error.message)
      if (error instanceof ProveedorExternoError) throw new BadGatewayException(error.message)
      throw error
    }
  }
}
