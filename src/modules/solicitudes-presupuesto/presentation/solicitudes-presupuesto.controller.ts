import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse,
  ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarSolicitudesPresupuesto } from '../application/gestionar-solicitudes-presupuesto.use-case'
import { DatosSolicitudDto, ListaSolicitudesDto, ListarSolicitudesDto, RendicionSolicitudDto,
  SolicitudIdDto, SolicitudPresupuestoDto } from './solicitud-presupuesto.dto'

const LECTORES = ['admin', 'presidenta', 'vicepresidente', 'coordinador'] as const
const EDITORES = ['admin', 'presidenta', 'vicepresidente'] as const
// Autorizar el desembolso es decisión de quien administra los fondos, distinta de quien los solicita.
const APROBADORES = ['admin', 'presidenta'] as const

@ApiTags('finanzas')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller('finanzas/solicitudes-presupuesto')
export class SolicitudesPresupuestoController {
  constructor(private readonly gestionar: GestionarSolicitudesPresupuesto) {}

  @Get()
  @Roles(...LECTORES)
  @ApiOkResponse({ type: ListaSolicitudesDto })
  listar(@Query() query: ListarSolicitudesDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(query, scope)
  }

  @Post()
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: SolicitudPresupuestoDto })
  crear(@Body() dto: DatosSolicitudDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.crear(dto, actor.id, scope)
  }

  @Patch(':id')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: SolicitudPresupuestoDto })
  editar(@Param() params: SolicitudIdDto, @Body() dto: DatosSolicitudDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.editar(params.id, dto, actor.id, scope)
  }

  @Post(':id/desembolsar')
  @Roles(...APROBADORES)
  @HttpCode(200)
  @ApiOkResponse({ type: SolicitudPresupuestoDto })
  desembolsar(@Param() params: SolicitudIdDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.desembolsar(params.id, actor.id, scope)
  }

  @Post(':id/reportar')
  @Roles(...EDITORES)
  @HttpCode(200)
  @ApiOkResponse({ type: SolicitudPresupuestoDto })
  reportar(@Param() params: SolicitudIdDto, @Body() dto: RendicionSolicitudDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.reportar(params.id, dto, actor.id, scope)
  }

  @Patch(':id/rendicion')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: SolicitudPresupuestoDto, description: 'Corrige comprobante y notas de una solicitud Reportada' })
  editarRendicion(@Param() params: SolicitudIdDto, @Body() dto: RendicionSolicitudDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.editarRendicion(params.id, dto, actor.id, scope)
  }

  @Delete(':id')
  @Roles(...EDITORES)
  @HttpCode(204)
  async eliminar(@Param() params: SolicitudIdDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    await this.gestionar.eliminar(params.id, actor.id, scope)
  }
}
