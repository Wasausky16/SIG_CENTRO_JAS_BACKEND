import { Body, Controller, Get, Header, HttpCode, NotFoundException, Param, Post, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse, ApiOkResponse,
  ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarPrivacidad } from '../application/gestionar-privacidad.use-case'
import { RecursoPrivacidadNoEncontrado, type Consentimiento, type SolicitudArco } from '../domain/privacidad'
import { PrivacidadAccesoDto, PrivacidadAsignarDto, PrivacidadConsentimientoDto, PrivacidadCrearSolicitudDto, PrivacidadFinalizarDto,
  PrivacidadListaSolicitudesDto, PrivacidadListarSolicitudesDto, PrivacidadPersonaIdDto, PrivacidadRecursoIdDto,
  PrivacidadRegistrarConsentimientoDto, PrivacidadSolicitudDto } from './privacidad.dto'

const GESTORES = ['admin', 'presidenta'] as const
const LECTORES = [...GESTORES, 'vicepresidente', 'coordinador'] as const
const consentimientoDto = (c: Consentimiento) => ({
  id: c.id, personaId: c.personaId, finalidad: c.finalidad, versionTexto: c.versionTexto,
  canal: c.canal, registradoPor: c.registradoPor, otorgadoEn: c.otorgadoEn.toISOString(),
  revocadoEn: c.revocadoEn?.toISOString() ?? null
})
const solicitudDto = (s: SolicitudArco) => ({
  id: s.id, personaId: s.personaId, tipo: s.tipo, estado: s.estado,
  recibidaEn: s.recibidaEn.toISOString(), venceEn: s.venceEn.toISOString(),
  resueltaEn: s.resueltaEn?.toISOString() ?? null, responsableId: s.responsableId,
  ...(s.motivo !== null ? { motivo: s.motivo } : {})
})

@ApiTags('privacidad')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o Estaca no autorizada' })
@Controller('privacidad')
export class PrivacidadController {
  constructor(private readonly gestionar: GestionarPrivacidad) {}

  @Get('personas/:personaId/consentimientos')
  @Roles(...LECTORES)
  @ApiOkResponse({ type: [PrivacidadConsentimientoDto] })
  async consentimientos(@Param() p: PrivacidadPersonaIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => (await this.gestionar.consentimientos(p.personaId, actor, scope))
      .map(consentimientoDto))
  }

  @Post('personas/:personaId/consentimientos')
  @Roles(...GESTORES)
  @ApiCreatedResponse({ type: PrivacidadConsentimientoDto })
  async registrar(@Param() p: PrivacidadPersonaIdDto, @Body() dto: PrivacidadRegistrarConsentimientoDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => consentimientoDto(await this.gestionar.registrarConsentimiento(
      p.personaId, dto, actor, scope)))
  }

  @Post('consentimientos/:id/revocar')
  @HttpCode(200)
  @Roles(...GESTORES)
  @ApiOkResponse({ type: PrivacidadConsentimientoDto })
  async revocar(@Param() p: PrivacidadRecursoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => consentimientoDto(await this.gestionar.revocarConsentimiento(p.id, actor, scope)))
  }

  @Post('personas/:personaId/solicitudes')
  @Roles(...GESTORES)
  @ApiCreatedResponse({ type: PrivacidadSolicitudDto })
  async crear(@Param() p: PrivacidadPersonaIdDto, @Body() dto: PrivacidadCrearSolicitudDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => solicitudDto(await this.gestionar.crearSolicitud(
      p.personaId, dto.tipo, actor, scope)))
  }

  @Get('solicitudes')
  @Roles(...LECTORES)
  @ApiOkResponse({ type: PrivacidadListaSolicitudesDto })
  async listar(@Query() q: PrivacidadListarSolicitudesDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    const resultado = await this.gestionar.solicitudes(q, actor, scope)
    return { items: resultado.items.map(solicitudDto), total: resultado.total, page: q.page, limit: q.limit }
  }

  @Get('solicitudes/:id')
  @Roles(...LECTORES)
  @ApiOkResponse({ type: PrivacidadSolicitudDto })
  async obtener(@Param() p: PrivacidadRecursoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => solicitudDto(await this.gestionar.solicitud(p.id, actor, scope)))
  }

  @Post('solicitudes/:id/asignar')
  @HttpCode(200)
  @Roles(...GESTORES)
  @ApiOkResponse({ type: PrivacidadSolicitudDto })
  async asignar(@Param() p: PrivacidadRecursoIdDto, @Body() dto: PrivacidadAsignarDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => solicitudDto(await this.gestionar.asignar(
      p.id, dto.responsableId, actor, scope)))
  }

  @Post('solicitudes/:id/resolver')
  @HttpCode(200)
  @Roles(...GESTORES)
  @ApiOkResponse({ type: PrivacidadSolicitudDto })
  async resolverSolicitud(@Param() p: PrivacidadRecursoIdDto, @Body() dto: PrivacidadFinalizarDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => solicitudDto(await this.gestionar.finalizar(
      p.id, 'resuelta', dto.motivo, actor, scope)))
  }

  @Post('solicitudes/:id/rechazar')
  @HttpCode(200)
  @Roles(...GESTORES)
  @ApiOkResponse({ type: PrivacidadSolicitudDto })
  async rechazar(@Param() p: PrivacidadRecursoIdDto, @Body() dto: PrivacidadFinalizarDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(async () => solicitudDto(await this.gestionar.finalizar(
      p.id, 'rechazada', dto.motivo, actor, scope)))
  }

  @Get('solicitudes/:id/acceso')
  @Roles(...GESTORES)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: PrivacidadAccesoDto })
  async acceso(@Param() p: PrivacidadRecursoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.acceso(p.id, actor, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof RecursoPrivacidadNoEncontrado) throw new NotFoundException(error.message)
      throw error
    }
  }
}
