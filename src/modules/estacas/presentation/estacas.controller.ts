import { Body, Controller, Get, HttpCode, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common'
import {
  ApiCookieAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiNotFoundResponse,
  ApiParam,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { CurrentScope, Roles } from '../../auth/presentation/http'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { CrearEstaca } from '../application/crear-estaca.use-case'
import { ListarEstacas } from '../application/listar-estacas.use-case'
import { GestionarEstacas } from '../application/gestionar-estacas.use-case'
import { type Estaca, EstacaNoEncontrada } from '../domain/estaca'
import { CrearEstacaDto, EditarEstacaDto, EstacaDto, EstacaIdDto, ListarEstacasDto } from './estaca.dto'

const aRespuesta = (estaca: Estaca) => ({
  id: estaca.id,
  codigo: estaca.codigo,
  nombre: estaca.nombre,
  activa: estaca.activa,
  creadaEn: estaca.creadaEn.toISOString()
})

@ApiTags('estacas')
@ApiCookieAuth('session')
@Controller('estacas')
export class EstacasController {
  constructor(
    private readonly listarEstacas: ListarEstacas,
    private readonly crearEstaca: CrearEstaca,
    private readonly gestionar: GestionarEstacas
  ) {}

  // Cualquier usuario autenticado; un rol de Estaca solo ve la suya.
  @Get()
  @ApiQuery({ name: 'incluirInactivas', required: false, type: Boolean })
  @ApiOkResponse({ type: [EstacaDto] })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  async listar(@Query() query: ListarEstacasDto, @CurrentScope() scope: StakeScope) {
    return (await this.listarEstacas.ejecutar(query.incluirInactivas, scope)).map(aRespuesta)
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstacaDto })
  @ApiNotFoundResponse({ description: 'Estaca no encontrada' })
  async obtener(@Param() params: EstacaIdDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => aRespuesta(await this.gestionar.obtener(params.id, scope)))
  }

  @Post()
  @HttpCode(201)
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiCreatedResponse({ type: EstacaDto })
  @ApiConflictResponse({ description: 'Nombre o código duplicado' })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  @ApiForbiddenResponse({ description: 'Rol no autorizado' })
  async crear(@Body() dto: CrearEstacaDto) {
    return aRespuesta(await this.crearEstaca.ejecutar({ codigo: dto.codigo, nombre: dto.nombre }))
  }

  @Patch(':id')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstacaDto })
  @ApiConflictResponse({ description: 'Nombre o código duplicado' })
  @ApiNotFoundResponse({ description: 'Estaca no encontrada' })
  async editar(@Param() params: EstacaIdDto, @Body() dto: EditarEstacaDto) {
    return this.resolver(async () => aRespuesta(await this.gestionar.editar(params.id, dto)))
  }

  @Post(':id/desactivar')
  @HttpCode(200)
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: EstacaDto })
  @ApiNotFoundResponse({ description: 'Estaca no encontrada' })
  async desactivar(@Param() params: EstacaIdDto) {
    return this.resolver(async () => aRespuesta(await this.gestionar.desactivar(params.id)))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof EstacaNoEncontrada) throw new NotFoundException(error.message)
      throw error
    }
  }
}
