import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import {
  ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags, ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { CurrentScope, Roles } from '../../auth/presentation/http'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { GestionarBarrios } from '../application/gestionar-barrios.use-case'
import { type Barrio, BarrioNoEncontrado } from '../domain/barrio'
import { BarrioDto, BarrioIdDto, CrearBarrioDto, EditarBarrioDto, ListarBarriosDto } from './barrio.dto'

const aRespuesta = (barrio: Barrio) => ({ ...barrio, creadoEn: barrio.creadoEn.toISOString() })

@ApiTags('barrios')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no autorizado' })
@Controller('barrios')
export class BarriosController {
  constructor(private readonly gestionar: GestionarBarrios) {}

  // Cualquier usuario autenticado; un rol de Estaca solo ve los barrios de la suya.
  @Get()
  @ApiQuery({ name: 'estacaId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'incluirInactivos', required: false, type: Boolean })
  @ApiOkResponse({ type: [BarrioDto] })
  async listar(@Query() query: ListarBarriosDto, @CurrentScope() scope: StakeScope) {
    return (await this.gestionar.listar(query.estacaId, query.incluirInactivos, scope)).map(aRespuesta)
  }

  @Post()
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiCreatedResponse({ type: BarrioDto })
  @ApiConflictResponse({ description: 'Barrio duplicado o Estaca no disponible' })
  async crear(@Body() dto: CrearBarrioDto) {
    return aRespuesta(await this.gestionar.crear(dto))
  }

  @Patch(':id')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: BarrioDto })
  @ApiConflictResponse({ description: 'Barrio duplicado o Estaca no disponible' })
  @ApiNotFoundResponse({ description: 'Barrio no encontrado' })
  async editar(@Param() params: BarrioIdDto, @Body() dto: EditarBarrioDto) {
    return this.resolver(async () => aRespuesta(await this.gestionar.editar(params.id, dto)))
  }

  @Post(':id/desactivar')
  @Roles('admin', 'presidenta', 'secretaria')
  @HttpCode(200)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: BarrioDto })
  @ApiNotFoundResponse({ description: 'Barrio no encontrado' })
  async desactivar(@Param() params: BarrioIdDto) {
    return this.resolver(async () => aRespuesta(await this.gestionar.desactivar(params.id)))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof BarrioNoEncontrado) throw new NotFoundException(error.message)
      throw error
    }
  }
}
