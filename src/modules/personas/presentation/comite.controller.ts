import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, NotFoundException, Param, Patch, Post, Query
} from '@nestjs/common'
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery,
  ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarComite } from '../application/gestionar-comite.use-case'
import { DniInvalidoError } from '../../proteccion-datos/domain/document-errors'
import { CargoNoEncontrado, DocumentoNoPermitido, DocumentoRequerido } from '../domain/comite'
import { PersonaDuplicada } from '../domain/persona'
import { CargoComiteRespuestaDto, ComiteIdDto, CrearCargoComiteDto, EditarCargoComiteDto,
  ListaComiteDto, ListarComiteDto, PosicionComiteDto } from './comite.dto'

@ApiTags('comite')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o Estaca no permitidos' })
@ApiBadRequestResponse({ description: 'Entrada inválida' })
@Controller('comite')
export class ComiteController {
  constructor(private readonly gestionar: GestionarComite) {}

  @Get()
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'cargo', required: false, format: 'uuid' })
  @ApiQuery({ name: 'alcance', required: false, enum: ['centro', 'estaca', 'barrio'],
    description: 'centro = Presidencia; estaca y barrio = líderes JAS por Estaca y barrio' })
  @ApiQuery({ name: 'activo', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: ListaComiteDto })
  listar(@Query() query: ListarComiteDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(query, scope)
  }

  @Get('cargos')
  @ApiOkResponse({ type: [PosicionComiteDto] })
  posiciones() { return this.gestionar.posiciones() }

  @Post()
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiCreatedResponse({ type: CargoComiteRespuestaDto })
  @ApiConflictResponse({ description: 'Cargo exclusivo ocupado o documento ya registrado' })
  crear(@Body() dto: CrearCargoComiteDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear(dto, actor.id, scope))
  }

  @Patch(':id')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CargoComiteRespuestaDto })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado' })
  editar(@Param() params: ComiteIdDto, @Body() dto: EditarCargoComiteDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id, dto, actor.id, scope))
  }

  @Delete(':id')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CargoComiteRespuestaDto })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado' })
  desactivar(@Param() params: ComiteIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.desactivar(params.id, actor.id, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof CargoNoEncontrado) throw new NotFoundException(error.message)
      if (error instanceof PersonaDuplicada) throw new ConflictException(error.message)
      if (error instanceof DocumentoRequerido || error instanceof DocumentoNoPermitido ||
        error instanceof DniInvalidoError) throw new BadRequestException(error.message)
      throw error
    }
  }
}
