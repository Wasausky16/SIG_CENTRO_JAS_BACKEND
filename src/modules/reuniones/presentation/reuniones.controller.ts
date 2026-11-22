import { BadRequestException, Body, ConflictException, Controller, Delete, Get,
  HttpCode, NotFoundException, Param, Patch, Post, Put, Query } from '@nestjs/common'
import { ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarReuniones } from '../application/gestionar-reuniones.use-case'
import { AcuerdoNoEncontrado, AcuerdoYaVinculado, ReferenciaReunionInvalida, ReunionNoEncontrada,
  TransicionAcuerdoInvalida } from '../domain/reunion'
import { ROLES_VERIFICADORES } from '../domain/verificacion'
import { AcuerdoIdDto, AcuerdoRespuestaDto, AsistentesDto, CrearAcuerdoDto,
  CrearReunionDto, EditarAcuerdoDto, EditarReunionDto, ListaAcuerdosDto,
  ListaReunionesDto, ListarReunionesDto, RechazarReporteDto, ReportarAcuerdoDto, ReunionDetalleDto, ReunionIdDto,
  ReunionRespuestaDto, TareaCreadaDto } from './reunion.dto'

const EDITORES = ['admin', 'presidenta', 'vicepresidente', 'coordinador'] as const
@ApiTags('reuniones')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@ApiBadRequestResponse({ description: 'Entrada o referencia inválida' })
@Controller('reuniones')
export class ReunionesController {
  constructor(private readonly gestionar: GestionarReuniones) {}
  @Roles(...EDITORES)
  @Get()
  @ApiOkResponse({ type: ListaReunionesDto })
  listar(@Query() query: ListarReunionesDto, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar({ ...query, desde: query.desde ? new Date(query.desde) : undefined,
      hasta: query.hasta ? new Date(query.hasta) : undefined }, scope)
  }
  @Roles(...EDITORES)
  @Get(':id')
  @ApiOkResponse({ type: ReunionDetalleDto })
  @ApiNotFoundResponse({ description: 'Reunión no encontrada o fuera de alcance' })
  obtener(@Param() params: ReunionIdDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.obtener(params.id, scope))
  }
  @Post()
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: ReunionRespuestaDto })
  crear(@Body() dto: CrearReunionDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear({ ...dto, iniciaEn: new Date(dto.iniciaEn) },
      actor.id, scope))
  }
  @Patch(':id')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: ReunionRespuestaDto })
  editar(@Param() params: ReunionIdDto, @Body() dto: EditarReunionDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id,
      { ...dto, iniciaEn: dto.iniciaEn ? new Date(dto.iniciaEn) : undefined }, actor.id, scope))
  }
  @Delete(':id')
  @HttpCode(204)
  @Roles(...EDITORES)
  async eliminar(@Param() params: ReunionIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.resolver(() => this.gestionar.eliminar(params.id, actor.id, scope))
  }
  @Put(':id/asistentes')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: ReunionDetalleDto })
  asistentes(@Param() params: ReunionIdDto, @Body() dto: AsistentesDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.asignarAsistentes(params.id, dto, actor.id, scope))
  }
  @Roles(...EDITORES)
  @Get(':id/acuerdos')
  @ApiOkResponse({ type: ListaAcuerdosDto })
  acuerdos(@Param() params: ReunionIdDto, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.acuerdos(params.id, scope))
  }
  @Post(':id/acuerdos')
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: AcuerdoRespuestaDto })
  crearAcuerdo(@Param() params: ReunionIdDto, @Body() dto: CrearAcuerdoDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crearAcuerdo(params.id, dto, actor.id, scope))
  }
  @Patch(':id/acuerdos/:acuerdoId')
  @Roles(...EDITORES)
  @ApiOkResponse({ type: AcuerdoRespuestaDto })
  editarAcuerdo(@Param() params: AcuerdoIdDto, @Body() dto: EditarAcuerdoDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editarAcuerdo(params.id, params.acuerdoId,
      dto, actor.id, scope))
  }
  @Post(':id/acuerdos/:acuerdoId/reportar')
  @HttpCode(200)
  @Roles(...EDITORES)
  @ApiOkResponse({ type: AcuerdoRespuestaDto, description: 'El responsable (o presidencia en su nombre) reporta el acuerdo como hecho; aún no cuenta como cumplido' })
  @ApiConflictResponse({ description: 'El acuerdo no está abierto o ya cambió de estado' })
  reportarAcuerdo(@Param() params: AcuerdoIdDto, @Body() dto: ReportarAcuerdoDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.reportarAcuerdo(params.id, params.acuerdoId, dto.nota, actor, scope))
  }
  @Post(':id/acuerdos/:acuerdoId/verificar')
  @HttpCode(200)
  @Roles(...ROLES_VERIFICADORES)
  @ApiOkResponse({ type: AcuerdoRespuestaDto, description: 'Presidencia verifica un acuerdo reportado: pasa a Cumplido. No sobre el propio acuerdo' })
  @ApiConflictResponse({ description: 'El acuerdo no está reportado o ya cambió de estado' })
  verificarAcuerdo(@Param() params: AcuerdoIdDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.verificarAcuerdo(params.id, params.acuerdoId, actor, scope))
  }
  @Post(':id/acuerdos/:acuerdoId/rechazar-reporte')
  @HttpCode(200)
  @Roles(...ROLES_VERIFICADORES)
  @ApiOkResponse({ type: AcuerdoRespuestaDto, description: 'Presidencia no acepta el reporte: vuelve a En progreso y el motivo queda en la auditoría' })
  @ApiConflictResponse({ description: 'El acuerdo no está reportado o ya cambió de estado' })
  rechazarReporte(@Param() params: AcuerdoIdDto, @Body() dto: RechazarReporteDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.rechazarReporte(params.id, params.acuerdoId, dto.motivo, actor, scope))
  }
  @Post(':id/acuerdos/:acuerdoId/crear-tarea')
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: TareaCreadaDto })
  crearTarea(@Param() params: AcuerdoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crearTarea(params.id, params.acuerdoId, actor.id, scope))
  }
  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof ReunionNoEncontrada || error instanceof AcuerdoNoEncontrado) {
        throw new NotFoundException(error.message)
      }
      if (error instanceof ReferenciaReunionInvalida) throw new BadRequestException(error.message)
      if (error instanceof AcuerdoYaVinculado || error instanceof TransicionAcuerdoInvalida) throw new ConflictException(error.message)
      throw error
    }
  }
}
