import { BadGatewayException, Body, Controller, Delete, Get, HttpCode, Post, Put, Query,
  ServiceUnavailableException } from '@nestjs/common'
import { ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser } from '../../auth/domain/auth.domain'
import { CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarTrello } from '../application/gestionar-trello.use-case'
import { IntegracionNoConfigurada, ProveedorExternoError } from '../domain/integracion'
import { TrelloAlcanceDto, TrelloEstadoDto, TrelloGuardarDto, TrelloListasDto, TrelloListasQueryDto,
  TrelloProbarDto, TrelloTablerosDto } from './trello.dto'

// Las conexiones son de la organización: solo los roles de Centro las administran.
const CENTRO = ['admin', 'presidenta', 'secretaria', 'direccion'] as const

@ApiTags('integraciones')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no permitido' })
@ApiBadRequestResponse({ description: 'Entrada inválida' })
@Roles(...CENTRO)
@Controller('integraciones/trello')
export class TrelloController {
  constructor(private readonly gestionar: GestionarTrello) {}

  @Get('config')
  @ApiOkResponse({ type: TrelloEstadoDto, description: 'Configuración sin claves ni tokens' })
  estado(@Query() q: TrelloAlcanceDto) { return this.gestionar.estado(q.estacaId ?? null) }

  @Put('config')
  @ApiOkResponse({ type: TrelloEstadoDto })
  guardar(@Body() dto: TrelloGuardarDto, @CurrentUser() actor: AuthUser) {
    return this.resolver(() => this.gestionar.guardar(dto.estacaId ?? null, dto, actor.id))
  }

  @Delete('config')
  @HttpCode(204)
  async desconectar(@Query() q: TrelloAlcanceDto, @CurrentUser() actor: AuthUser) {
    await this.gestionar.desconectar(q.estacaId ?? null, actor.id)
  }

  @Post('probar')
  @HttpCode(200)
  @ApiOkResponse({ type: TrelloTablerosDto })
  probar(@Body() dto: TrelloProbarDto) {
    return this.resolver(() => this.gestionar.probar(dto.estacaId ?? null, dto))
  }

  @Get('listas')
  @ApiOkResponse({ type: TrelloListasDto })
  listas(@Query() q: TrelloListasQueryDto) {
    return this.resolver(() => this.gestionar.listas(q.estacaId ?? null, q.boardId))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof IntegracionNoConfigurada) throw new ServiceUnavailableException(error.message)
      if (error instanceof ProveedorExternoError) throw new BadGatewayException(error.message)
      throw error
    }
  }
}
