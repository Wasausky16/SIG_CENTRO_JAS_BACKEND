import {
  BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Patch, Post, Put, Query
} from '@nestjs/common'
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery,
  ApiTags, ApiUnauthorizedResponse
} from '@nestjs/swagger'
import type { StakeScope, AuthUser } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarActividades } from '../application/gestionar-actividades.use-case'
import { ActividadNoEncontrada, FechasInvalidas, ReferenciaInvalida } from '../domain/actividad'
import {
  ActividadDetalleDto, ActividadIdDto, ActividadRespuestaDto, AsignacionesDto,
  ChecklistDto, CrearActividadDto, EditarActividadDto, EstadoActividadDto,
  ListaActividadesDto, ListarActividadesDto
} from './actividad.dto'

const EDITORES = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const

@ApiTags('actividades')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@ApiBadRequestResponse({ description: 'Entrada o referencia inválida' })
@Controller('actividades')
export class ActividadesController {
  constructor(private readonly gestionar: GestionarActividades) {}

  @Get()
  @ApiQuery({ name: 'estacaId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'estado', required: false, enum: ['Planificada', 'En Curso', 'Finalizada', 'Cancelada'] })
  @ApiQuery({ name: 'desde', required: false, format: 'date' })
  @ApiQuery({ name: 'hasta', required: false, format: 'date' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: ListaActividadesDto })
  listar(@Query() query: ListarActividadesDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(query, scope)
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ActividadDetalleDto })
  @ApiNotFoundResponse({ description: 'Actividad no encontrada o fuera de alcance' })
  obtener(@Param() params: ActividadIdDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.obtener(params.id, scope))
  }

  @Post()
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: ActividadRespuestaDto })
  crear(@Body() dto: CrearActividadDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear(dto, actor.id, scope))
  }

  @Patch(':id')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ActividadRespuestaDto })
  editar(@Param() params: ActividadIdDto, @Body() dto: EditarActividadDto,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id, dto, scope))
  }

  @Delete(':id')
  @HttpCode(204)
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiConflictResponse({ description: 'Solo se elimina una actividad planificada' })
  async eliminar(@Param() params: ActividadIdDto, @CurrentScope() scope: StakeScope) {
    await this.resolver(() => this.gestionar.eliminar(params.id, scope))
  }

  @Put(':id/asignaciones')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ActividadDetalleDto })
  asignar(@Param() params: ActividadIdDto, @Body() dto: AsignacionesDto,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.asignar(params.id,
      dto.map((a) => ({ personaId: a.personaId, rol: a.rol ?? null })), scope))
  }

  @Put(':id/checklist')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ActividadDetalleDto })
  guardarChecklist(@Param() params: ActividadIdDto, @Body() dto: ChecklistDto,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.guardarChecklist(params.id, dto, scope))
  }

  @Post(':id/estado')
  @HttpCode(200)
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ActividadRespuestaDto })
  @ApiConflictResponse({ description: 'Transición de estado no permitida' })
  cambiarEstado(@Param() params: ActividadIdDto, @Body() dto: EstadoActividadDto,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.estado(params.id, dto.estado, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof ActividadNoEncontrada) throw new NotFoundException(error.message)
      if (error instanceof ReferenciaInvalida || error instanceof FechasInvalidas) {
        throw new BadRequestException(error.message)
      }
      throw error
    }
  }
}
