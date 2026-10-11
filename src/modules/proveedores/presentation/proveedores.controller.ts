import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse,
  ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser } from '../../auth/domain/auth.domain'
import { CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarProveedores } from '../application/gestionar-proveedores.use-case'
import { CotizacionesDto, CrearProveedorDto, EditarProveedorDto, ListaProveedoresDto,
  ListarProveedoresDto, ProveedorDto, ProveedorIdDto } from './proveedores.dto'

@ApiTags('proveedores')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no permitido' })
@Roles('admin', 'presidenta', 'secretaria', 'direccion')
@Controller('proveedores')
export class ProveedoresController {
  constructor(private readonly gestionar: GestionarProveedores) {}

  @Get()
  @ApiOkResponse({ type: ListaProveedoresDto })
  listar(@Query() query: ListarProveedoresDto) {
    return this.gestionar.listar(query.page, query.limit)
  }
  @Get(':id')
  @ApiOkResponse({ type: ProveedorDto })
  obtener(@Param() params: ProveedorIdDto) { return this.gestionar.obtener(params.id) }

  @Post()
  @ApiCreatedResponse({ type: ProveedorDto })
  crear(@Body() dto: CrearProveedorDto, @CurrentUser() actor: AuthUser) {
    return this.gestionar.crear(dto, actor.id)
  }
  @Patch(':id')
  @ApiOkResponse({ type: ProveedorDto })
  editar(@Param() params: ProveedorIdDto, @Body() dto: EditarProveedorDto,
    @CurrentUser() actor: AuthUser) {
    return this.gestionar.editar(params.id, dto, actor.id)
  }
  @Delete(':id')
  @HttpCode(204)
  async eliminar(@Param() params: ProveedorIdDto, @CurrentUser() actor: AuthUser) {
    await this.gestionar.eliminar(params.id, actor.id)
  }
  @Put(':id/cotizaciones')
  @ApiOkResponse({ type: ProveedorDto })
  cotizaciones(@Param() params: ProveedorIdDto, @Body() dto: CotizacionesDto,
    @CurrentUser() actor: AuthUser) {
    return this.gestionar.cotizaciones(params.id, dto, actor.id)
  }
}
