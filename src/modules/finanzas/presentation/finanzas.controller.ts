import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse,
  ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarFinanzas } from '../application/gestionar-finanzas.use-case'
import { CrearTransaccionDto, EditarTransaccionDto, FiltroFinanzasDto,
  ListaTransaccionesDto, ListarTransaccionesDto, ResumenFinancieroDto,
  TransaccionDto, TransaccionIdDto } from './finanzas.dto'

const LECTORES = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const
const EDITORES = ['admin', 'presidenta', 'secretaria', 'direccion'] as const

@ApiTags('finanzas')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller('finanzas')
export class FinanzasController {
  constructor(private readonly gestionar: GestionarFinanzas) {}

  @Get('transacciones')
  @Roles(...LECTORES)
  @ApiOkResponse({ type: ListaTransaccionesDto })
  listar(@Query() query: ListarTransaccionesDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(query, scope)
  }

  @Get('resumen')
  @Roles(...LECTORES)
  @ApiOkResponse({ type: ResumenFinancieroDto })
  resumen(@Query() query: FiltroFinanzasDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.resumen(query, scope)
  }

  @Get('exportar.csv')
  @Roles(...LECTORES)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="transacciones.csv"')
  exportar(@Query() query: FiltroFinanzasDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.exportar(query, scope)
  }

  @Post('transacciones')
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: TransaccionDto })
  crear(@Body() dto: CrearTransaccionDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.gestionar.crear(dto, actor.id, scope)
  }

  @Patch('transacciones/:id')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: TransaccionDto })
  editar(@Param() params: TransaccionIdDto, @Body() dto: EditarTransaccionDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.editar(params.id, dto, actor.id, scope)
  }

  @Delete('transacciones/:id')
  @Roles(...EDITORES)
  @HttpCode(204)
  async eliminar(@Param() params: TransaccionIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.gestionar.eliminar(params.id, actor.id, scope)
  }
}
