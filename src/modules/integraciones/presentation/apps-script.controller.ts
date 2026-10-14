import { BadGatewayException, Body, Controller, Get, HttpCode, Post, Put,
  ServiceUnavailableException } from '@nestjs/common'
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarAppsScript } from '../application/gestionar-apps-script.use-case'
import { esUrlAppsScript, IntegracionNoConfigurada, ProveedorExternoError } from '../domain/integracion'

const CENTRO = ['admin', 'presidenta', 'secretaria', 'direccion'] as const

class AppsScriptConfigDto extends createZodDto(z.strictObject({
  webAppUrl: z.string().trim().max(500).refine((v) => v === '' || esUrlAppsScript(v),
    { message: 'Debe ser la URL de una aplicación web de Google Apps Script' })
})) {}
class AppsScriptEstadoDto extends createZodDto(z.object({ webAppUrl: z.string(), configurada: z.boolean() })) {}
class AppsScriptCodigoDto extends createZodDto(z.object({ codigo: z.string() })) {}
class AppsScriptResultadoDto extends createZodDto(z.object({
  voluntarios: z.number().int(), actividades: z.number().int(), finanzas: z.number().int()
})) {}

@ApiTags('integraciones')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no permitido' })
@ApiBadRequestResponse({ description: 'Entrada inválida' })
@Roles(...CENTRO)
@Controller('integraciones/apps-script')
export class AppsScriptController {
  constructor(private readonly gestionar: GestionarAppsScript) {}

  @Get('config')
  @ApiOkResponse({ type: AppsScriptEstadoDto })
  estado() { return this.gestionar.estado() }

  @Put('config')
  @ApiOkResponse({ type: AppsScriptEstadoDto })
  guardar(@Body() dto: AppsScriptConfigDto, @CurrentUser() actor: AuthUser) {
    return this.gestionar.guardarUrl(dto.webAppUrl, actor.id)
  }

  // Idempotente: genera la clave de sincronización la primera vez y devuelve el Code.gs listo para pegar.
  @Post('codigo')
  @HttpCode(200)
  @ApiOkResponse({ type: AppsScriptCodigoDto, description: 'Contiene la clave de sincronización: no compartir' })
  codigo(@CurrentUser() actor: AuthUser) { return this.gestionar.codigo(actor.id) }

  @Post('sincronizar')
  @HttpCode(200)
  @ApiOkResponse({ type: AppsScriptResultadoDto })
  async sincronizar(@CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    try { return await this.gestionar.sincronizar(scope, actor.id) } catch (error) {
      if (error instanceof IntegracionNoConfigurada) throw new ServiceUnavailableException(error.message)
      if (error instanceof ProveedorExternoError) throw new BadGatewayException(error.message)
      throw error
    }
  }
}
