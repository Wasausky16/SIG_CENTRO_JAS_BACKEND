import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common'
import {
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { Roles } from '../../auth/presentation/http'
import { CrearEstaca } from '../application/crear-estaca.use-case'
import { ListarEstacas } from '../application/listar-estacas.use-case'
import type { Estaca } from '../domain/estaca'
import { CrearEstacaDto, EstacaDto } from './estaca.dto'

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
    private readonly crearEstaca: CrearEstaca
  ) {}

  @Get()
  @ApiOkResponse({ type: [EstacaDto] })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  async listar() {
    return (await this.listarEstacas.ejecutar()).map(aRespuesta)
  }

  @Post()
  @HttpCode(201)
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiCreatedResponse({ type: EstacaDto })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  @ApiForbiddenResponse({ description: 'Rol no autorizado' })
  async crear(@Body() dto: CrearEstacaDto) {
    return aRespuesta(await this.crearEstaca.ejecutar({ codigo: dto.codigo, nombre: dto.nombre }))
  }
}
