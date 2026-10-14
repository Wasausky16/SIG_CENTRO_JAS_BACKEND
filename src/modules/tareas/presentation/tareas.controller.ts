import { BadRequestException, Body, Controller, Delete, Get, HttpCode, NotFoundException,
  Param, Patch, Post, Query } from '@nestjs/common'
import { ApiBadRequestResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarTareas } from '../application/gestionar-tareas.use-case'
import { ReferenciaTareaInvalida, TareaNoEncontrada } from '../domain/tarea'
import { CrearTareaDto, EditarTareaDto, ListaTareasDto, ListarTareasDto,
  TareaIdDto, TareaRespuestaDto } from './tarea.dto'

const EDITORES = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const
@ApiTags('tareas')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@ApiBadRequestResponse({ description: 'Entrada o referencia inválida' })
@Controller('tareas')
export class TareasController {
  constructor(private readonly gestionar: GestionarTareas) {}
  @Roles(...EDITORES)
  @Get()
  @ApiOkResponse({ type: ListaTareasDto })
  listar(@Query() query: ListarTareasDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(query, scope)
  }
  @Roles(...EDITORES)
  @Get(':id')
  @ApiOkResponse({ type: TareaRespuestaDto })
  @ApiNotFoundResponse({ description: 'Tarea no encontrada o fuera de alcance' })
  obtener(@Param() params: TareaIdDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.obtener(params.id, scope))
  }
  @Post()
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: TareaRespuestaDto })
  crear(@Body() dto: CrearTareaDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear(dto, actor.id, scope))
  }
  @Patch(':id')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: TareaRespuestaDto })
  editar(@Param() params: TareaIdDto, @Body() dto: EditarTareaDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id, dto, actor.id, scope))
  }
  @Delete(':id')
  @HttpCode(204)
  @Roles(...EDITORES)
  async eliminar(@Param() params: TareaIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.resolver(() => this.gestionar.eliminar(params.id, actor.id, scope))
  }
  @Post(':id/sincronizar')
  @HttpCode(200)
  @Roles(...EDITORES)
  @ApiOkResponse({ type: TareaRespuestaDto, description: 'Devuelve el estado real, incluso fallida' })
  sincronizar(@Param() params: TareaIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.sincronizar(params.id, actor.id, scope))
  }
  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof TareaNoEncontrada) throw new NotFoundException(error.message)
      if (error instanceof ReferenciaTareaInvalida) throw new BadRequestException(error.message)
      throw error
    }
  }
}
