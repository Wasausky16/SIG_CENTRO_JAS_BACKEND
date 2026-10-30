import { BadRequestException, Body, Controller, Get, HttpCode, NotFoundException, Param, Post, Put, Query } from '@nestjs/common'
import { ApiBadRequestResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarAsistencia } from '../application/gestionar-asistencia.use-case'
import { PersonaInvalida, PersonaNoParticipante, RecursoNoEncontrado } from '../domain/asistencia'
import { FiltroReportesDto, HistorialRespuestaDto, ListaReportesDto, ListadoQueryDto, ListadoRespuestaDto,
  NotasReporteDto,
  PersonaParamsDto, RegistrosDto, ReporteRespuestaDto, SesionParamsDto,
  SesionRespuestaDto } from './asistencia.dto'

const EDITORES = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const
const LECTORES = [...EDITORES, 'lectura'] as const

@ApiTags('asistencia')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@ApiBadRequestResponse({ description: 'Entrada o persona inválida' })
@ApiNotFoundResponse({ description: 'Recurso no encontrado o fuera de alcance' })
@Controller()
export class AsistenciaController {
  constructor(private readonly gestionar: GestionarAsistencia) {}

  @Put('actividades/:id/sesiones/:fecha/asistencia')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'fecha', format: 'date' })
  @ApiOkResponse({ type: SesionRespuestaDto })
  reemplazar(@Param() params: SesionParamsDto, @Body() dto: RegistrosDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.reemplazar(params.id, params.fecha, dto, actor, scope))
  }

  @Get('actividades/:id/sesiones/:fecha/asistencia')
  @Roles(...LECTORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'fecha', format: 'date' })
  @ApiOkResponse({ type: SesionRespuestaDto })
  sesion(@Param() params: SesionParamsDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.sesion(params.id, params.fecha, scope))
  }

  // Incluye celular y fecha de nacimiento: solo roles que editan (el rol lectura no ve contacto).
  @Get('actividades/:id/sesiones/:fecha/listado')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'fecha', format: 'date' })
  @ApiQuery({ name: 'tipo', enum: ['confirmados', 'asistencia'], description: 'Confirmados o asistencia real, como los PDF' })
  @ApiOkResponse({ type: ListadoRespuestaDto })
  listado(@Param() params: SesionParamsDto, @Query() query: ListadoQueryDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.listado(params.id, params.fecha, query.tipo, scope))
  }

  @Post('actividades/:id/sesiones/:fecha/reporte')
  @HttpCode(201)
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'fecha', format: 'date' })
  @ApiCreatedResponse({ type: ReporteRespuestaDto })
  generarReporte(@Param() params: SesionParamsDto, @Body() dto: NotasReporteDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.generarReporte(params.id, params.fecha,
      dto.notas, actor, scope))
  }

  @Get('reportes-asistencia')
  @Roles(...LECTORES)
  @ApiQuery({ name: 'actividadId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiOkResponse({ type: ListaReportesDto })
  reportes(@Query() query: FiltroReportesDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.reportes(query, scope)
  }

  @Get('personas/:id/asistencia')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: HistorialRespuestaDto })
  historial(@Param() params: PersonaParamsDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.historial(params.id, actor, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof RecursoNoEncontrado) throw new NotFoundException(error.message)
      if (error instanceof PersonaInvalida || error instanceof PersonaNoParticipante) throw new BadRequestException(error.message)
      throw error
    }
  }
}
