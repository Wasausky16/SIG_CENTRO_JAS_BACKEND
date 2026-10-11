import { Body, Controller, Get, HttpCode, Post, UseGuards } from '@nestjs/common'
import { ApiCreatedResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import { RequireAuthGuard } from '../../../common/auth.guard'
import { CrearEstaca } from '../application/crear-estaca.use-case'
import { ListarEstacas } from '../application/listar-estacas.use-case'
import type { Estaca } from '../domain/estaca'
import { CrearEstacaDto, EstacaDto } from './estaca.dto'

const aRespuesta = (estaca: Estaca) => ({
  id: estaca.id,
  nombre: estaca.nombre,
  creadaEn: estaca.creadaEn.toISOString()
})

@ApiTags('estacas')
@Controller('estacas')
export class EstacasController {
  constructor(
    private readonly listarEstacas: ListarEstacas,
    private readonly crearEstaca: CrearEstaca
  ) {}

  @Get()
  @UseGuards(RequireAuthGuard)
  @ApiOkResponse({ type: [EstacaDto] })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  async listar() {
    return (await this.listarEstacas.ejecutar()).map(aRespuesta)
  }

  @Post()
  @HttpCode(201)
  @UseGuards(RequireAuthGuard)
  @ApiCreatedResponse({ type: EstacaDto })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  async crear(@Body() dto: CrearEstacaDto) {
    return aRespuesta(await this.crearEstaca.ejecutar(dto.nombre))
  }
}
