import { BadGatewayException, BadRequestException, Body, Controller, Get, HttpCode, HttpException, HttpStatus,
  NotFoundException, Param, Post, ServiceUnavailableException } from '@nestjs/common'
import { ApiBadGatewayResponse, ApiBadRequestResponse, ApiCookieAuth, ApiForbiddenResponse, ApiNoContentResponse,
  ApiNotFoundResponse, ApiOkResponse, ApiResponse, ApiServiceUnavailableResponse, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { AnalizarMinuta } from '../application/analizar-minuta.use-case'
import { ConversarAsistente } from '../application/conversar-asistente.use-case'
import { ConsultarEstado } from '../application/consultar-estado.use-case'
import { ConsultarSeguimiento } from '../application/consultar-seguimiento.use-case'
import { RegistrarRevision } from '../application/registrar-revision.use-case'
import { AsistenteNoDisponible, CuotaDiariaExcedida, EjecucionNoEncontrada, MinutaInvalida, ProveedorIAError,
  RespuestaIAInvalida, ReunionNoDisponible, TopeMensualAlcanzado } from '../domain/asistente'
import { MensajeInvalido } from '../domain/chat'
import { AnalizarMinutaDto, BorradorRespuestaDto, ChatDto, ChatRespuestaDto, EjecucionIdDto, EstadoRespuestaDto, ReunionIdDto, RevisionDto,
  SeguimientoRespuestaDto } from './asistente.dto'

// Mismos roles que pueden editar reuniones: el asistente trabaja sobre lo que ellos ya administran.
const EDITORES = ['admin', 'presidenta', 'vicepresidente', 'coordinador'] as const

@ApiTags('asistente')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller('asistente')
export class AsistenteController {
  constructor(
    private readonly analizarMinuta: AnalizarMinuta,
    private readonly registrarRevision: RegistrarRevision,
    private readonly consultarSeguimiento: ConsultarSeguimiento,
    private readonly consultarEstado: ConsultarEstado,
    private readonly conversar: ConversarAsistente
  ) {}

  @Roles(...EDITORES)
  @Get('estado')
  @ApiOkResponse({ type: EstadoRespuestaDto, description: 'Disponibilidad del asistente y cuota del usuario' })
  estado(@CurrentUser() actor: AuthUser) {
    return this.consultarEstado.ejecutar(actor.id)
  }

  @Roles(...EDITORES)
  @Get('seguimiento')
  @ApiOkResponse({ type: SeguimientoRespuestaDto, description: 'Recordatorios de acuerdos abiertos y cumplimiento por reunión' })
  seguimiento(@CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.consultarSeguimiento.ejecutar(actor.id, scope)
  }

  @Roles(...EDITORES)
  @Post('chat')
  @HttpCode(200)
  @ApiOkResponse({ type: ChatRespuestaDto, description: 'Respuesta de Jasito. Si la IA no está disponible responde en modo básico (sin error)' })
  @ApiBadRequestResponse({ description: 'Mensaje vacío o demasiado largo' })
  chat(@Body() dto: ChatDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.conversar.ejecutar(dto.mensaje, dto.historial, actor, scope))
  }

  @Roles(...EDITORES)
  @Post('reuniones/:id/analizar')
  @HttpCode(200)
  @ApiOkResponse({ type: BorradorRespuestaDto, description: 'Borrador de acuerdos: no se crea nada hasta que la persona lo confirme' })
  @ApiBadRequestResponse({ description: 'Notas vacías o demasiado largas' })
  @ApiNotFoundResponse({ description: 'Reunión no encontrada o fuera de alcance' })
  @ApiResponse({ status: 429, description: 'Cuota diaria de análisis agotada' })
  @ApiBadGatewayResponse({ description: 'El servicio de IA falló o devolvió una respuesta inválida' })
  @ApiServiceUnavailableResponse({ description: 'Asistente apagado, sin clave o con el tope mensual alcanzado' })
  analizar(@Param() params: ReunionIdDto, @Body() dto: AnalizarMinutaDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.analizarMinuta.ejecutar(params.id, dto.texto, actor.id, scope))
  }

  @Roles(...EDITORES)
  @Post('ejecuciones/:id/revision')
  @HttpCode(204)
  @ApiNoContentResponse({ description: 'Revisión registrada' })
  @ApiNotFoundResponse({ description: 'Análisis no encontrado' })
  async revision(@Param() params: EjecucionIdDto, @Body() dto: RevisionDto, @CurrentUser() actor: AuthUser) {
    await this.resolver(() => this.registrarRevision.ejecutar(params.id, dto, actor.id))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof ReunionNoDisponible || error instanceof EjecucionNoEncontrada) throw new NotFoundException(error.message)
      if (error instanceof MinutaInvalida || error instanceof MensajeInvalido) throw new BadRequestException(error.message)
      if (error instanceof CuotaDiariaExcedida) throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS)
      if (error instanceof AsistenteNoDisponible || error instanceof TopeMensualAlcanzado) {
        throw new ServiceUnavailableException(error.message)
      }
      if (error instanceof ProveedorIAError || error instanceof RespuestaIAInvalida) throw new BadGatewayException(error.message)
      throw error
    }
  }
}
