import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode, HttpException, HttpStatus,
  NotFoundException, Param, Patch, Post, Query, Req
} from '@nestjs/common'
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery,
  ApiResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarComite } from '../application/gestionar-comite.use-case'
import { DniInvalidoError } from '../../proteccion-datos/domain/document-errors'
import { CargoNoEncontrado, CuentaNoPermitida, CuentaNoRegistrada, DocumentoNoPermitido, DocumentoRequerido,
  SubcomiteSoloPresidencia } from '../domain/comite'
import { CatalogoInvalido, LimiteRevelacionesAlcanzado, PersonaDuplicada } from '../domain/persona'
import { CargoComiteRespuestaDto, ComiteIdDto, CrearCargoComiteDto, CrearPosicionDto, CuentaReveladaDto,
  EditarCargoComiteDto, EditarPosicionDto, ListaComiteDto, ListarComiteDto, ListarPosicionesDto, PosicionComiteDto,
  RevelarCuentaDto } from './comite.dto'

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
  @ApiQuery({ name: 'subcomiteId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'alcance', required: false, enum: ['centro', 'estaca', 'barrio'],
    description: 'centro = Presidencia; estaca y barrio = líderes JAS por Estaca y barrio' })
  @ApiQuery({ name: 'activo', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: ListaComiteDto })
  listar(@Query() query: ListarComiteDto, @CurrentScope() scope: StakeScope, @CurrentUser() actor: AuthUser) {
    return this.gestionar.listar(query, scope, actor)
  }

  @Get('cargos')
  @ApiQuery({ name: 'incluirInactivos', required: false, type: Boolean,
    description: 'Solo lo respetan admin y presidenta, que administran los cargos' })
  @ApiOkResponse({ type: [PosicionComiteDto] })
  posiciones(@Query() query: ListarPosicionesDto, @CurrentUser() actor: AuthUser) {
    return this.gestionar.posiciones(query.incluirInactivos ?? false, actor)
  }

  @Post('cargos')
  @Roles('admin', 'presidenta')
  @ApiCreatedResponse({ type: PosicionComiteDto })
  @ApiConflictResponse({ description: 'Ya existe un cargo con ese nombre' })
  crearPosicion(@Body() dto: CrearPosicionDto, @CurrentUser() actor: AuthUser) {
    return this.resolver(() => this.gestionar.crearPosicion(dto, actor.id))
  }

  @Patch('cargos/:id')
  @Roles('admin', 'presidenta')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PosicionComiteDto })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado' })
  @ApiConflictResponse({ description: 'Ya existe un cargo con ese nombre' })
  editarPosicion(@Param() params: ComiteIdDto, @Body() dto: EditarPosicionDto, @CurrentUser() actor: AuthUser) {
    return this.resolver(() => this.gestionar.editarPosicion(params.id, dto, actor.id))
  }

  @Post()
  @Roles('admin', 'presidenta')
  @ApiCreatedResponse({ type: CargoComiteRespuestaDto })
  @ApiConflictResponse({ description: 'Cargo exclusivo ocupado o documento ya registrado' })
  crear(@Body() dto: CrearCargoComiteDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear(dto, actor.id, scope))
  }

  @Patch(':id')
  @Roles('admin', 'presidenta')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CargoComiteRespuestaDto })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado' })
  editar(@Param() params: ComiteIdDto, @Body() dto: EditarCargoComiteDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id, dto, actor.id, scope))
  }

  @Post(':id/revelar-cuenta')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Roles('admin', 'presidenta')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CuentaReveladaDto, description: 'Número de cuenta completo; acceso auditado',
    headers: { 'Cache-Control': { schema: { type: 'string', example: 'no-store' } } } })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado o la persona no tiene cuenta registrada' })
  @ApiResponse({ status: 429, description: 'Más de 30 revelaciones en la última hora' })
  revelarCuenta(@Param() params: ComiteIdDto, @Body() dto: RevelarCuentaDto, @Req() request: { ip: string },
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.revelarCuenta(params.id, dto.motivo, request.ip, actor, scope))
  }

  @Delete(':id')
  @Roles('admin', 'presidenta')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: CargoComiteRespuestaDto })
  @ApiNotFoundResponse({ description: 'Cargo no encontrado' })
  desactivar(@Param() params: ComiteIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.desactivar(params.id, actor.id, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof CargoNoEncontrado || error instanceof CuentaNoRegistrada) {
        throw new NotFoundException(error.message)
      }
      if (error instanceof LimiteRevelacionesAlcanzado) {
        throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS)
      }
      if (error instanceof PersonaDuplicada) throw new ConflictException(error.message)
      if (error instanceof DocumentoRequerido || error instanceof DocumentoNoPermitido ||
        error instanceof DniInvalidoError || error instanceof CuentaNoPermitida || error instanceof SubcomiteSoloPresidencia ||
        error instanceof CatalogoInvalido) throw new BadRequestException(error.message)
      throw error
    }
  }
}
