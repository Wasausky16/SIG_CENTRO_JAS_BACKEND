import { Body, Controller, Get, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import {
  ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { Roles } from '../../auth/presentation/http'
import { GestionarCatalogos } from '../application/gestionar-catalogos.use-case'
import { CatalogoNoEncontrado } from '../domain/catalogo'
import {
  CatalogoDto, CatalogoIdDto, CrearCatalogoDto, EditarCatalogoDto, ListarCatalogosDto
} from './catalogo.dto'

@ApiTags('catalogos')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@Controller('catalogos')
export class CatalogosController {
  constructor(private readonly gestionar: GestionarCatalogos) {}

  @Get()
  @ApiQuery({ name: 'tipo', required: false, enum: [
    'volunteer_area', 'volunteer_role', 'supplier_category',
    'finance_category', 'activity_type', 'meeting_type'
  ] })
  @ApiQuery({ name: 'incluirInactivos', required: false, type: Boolean })
  @ApiOkResponse({ type: [CatalogoDto] })
  async listar(@Query() query: ListarCatalogosDto) {
    return this.gestionar.listar(query.tipo, query.incluirInactivos)
  }

  @Post()
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiCreatedResponse({ type: CatalogoDto })
  @ApiForbiddenResponse({ description: 'Rol no autorizado' })
  @ApiConflictResponse({ description: 'Etiqueta duplicada en el tipo' })
  async crear(@Body() dto: CrearCatalogoDto) {
    return this.gestionar.crear(dto)
  }

  @Patch(':id')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CatalogoDto })
  @ApiForbiddenResponse({ description: 'Rol no autorizado' })
  @ApiConflictResponse({ description: 'Etiqueta duplicada en el tipo' })
  @ApiNotFoundResponse({ description: 'Elemento no encontrado' })
  async editar(@Param() params: CatalogoIdDto, @Body() dto: EditarCatalogoDto) {
    try { return await this.gestionar.editar(params.id, dto) } catch (error) {
      if (error instanceof CatalogoNoEncontrado) throw new NotFoundException(error.message)
      throw error
    }
  }
}
