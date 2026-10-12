import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Header, HttpCode,
  HttpException, HttpStatus, NotFoundException, Param, Patch, Post, Put, Query, Req
} from '@nestjs/common'
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery,
  ApiTags, ApiUnauthorizedResponse, ApiResponse
} from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarPersonas } from '../application/gestionar-personas.use-case'
import { DniInvalidoError } from '../../proteccion-datos/domain/document-errors'
import { CatalogoInvalido, LimiteRevelacionesAlcanzado, PersonaDuplicada, PersonaNoEncontrada, ReferenciaNoEncontrada, TerritorioInvalido } from '../domain/persona'
import {
  CargoDto, CargoRespuestaDto, CrearPersonaDto, DocumentoReveladoDto, EditarPersonaDto, ListaPersonasDto,
  ListarPersonasDto, ParticipanteDto, PersonaDetalleDto, PersonaIdDto, PersonaRespuestaDto,
  RevelarDocumentoDto, VoluntarioDto
} from './persona.dto'

const EDITORES = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const

@ApiTags('personas')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@ApiBadRequestResponse({ description: 'Entrada o territorio inválido' })
@Controller('personas')
export class PersonasController {
  constructor(private readonly gestionar: GestionarPersonas) {}

  @Get()
  @ApiQuery({ name: 'q', required: false, description: 'Nombre parcial o número de documento exacto (DNI, CE o pasaporte)' })
  @ApiQuery({ name: 'estacaId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'barrioId', required: false, format: 'uuid' })
  @ApiQuery({ name: 'perfil', required: false, enum: ['participante', 'voluntario', 'lider'] })
  @ApiQuery({ name: 'activo', required: false, type: Boolean })
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Máximo 100' })
  @ApiOkResponse({ type: ListaPersonasDto })
  listar(@Query() query: ListarPersonasDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.gestionar.listar(actor, scope, query)
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PersonaDetalleDto })
  @ApiNotFoundResponse({ description: 'Persona no encontrada o fuera de alcance' })
  obtener(@Param() params: PersonaIdDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.obtener(params.id, actor, scope))
  }

  @Post(':id/revelar-documento')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: DocumentoReveladoDto, description: 'DNI completo; acceso auditado',
    headers: { 'Cache-Control': { schema: { type: 'string', example: 'no-store' } } } })
  @ApiNotFoundResponse({ description: 'Persona no encontrada o fuera de alcance' })
  @ApiResponse({ status: 429, description: 'Más de 30 revelaciones en la última hora' })
  revelarDocumento(@Param() params: PersonaIdDto, @Body() dto: RevelarDocumentoDto,
    @Req() request: { ip: string }, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.revelarDocumento(params.id, dto.motivo, request.ip, actor, scope))
  }

  @Post()
  @Roles(...EDITORES)
  @ApiCreatedResponse({ type: PersonaRespuestaDto })
  @ApiConflictResponse({ description: 'Documento ya registrado' })
  crear(@Body() dto: CrearPersonaDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.crear(dto, actor, scope))
  }

  @Patch(':id')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PersonaRespuestaDto })
  @ApiConflictResponse({ description: 'Documento ya registrado' })
  editar(@Param() params: PersonaIdDto, @Body() dto: EditarPersonaDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.editar(params.id, dto, actor, scope))
  }

  @Post(':id/desactivar')
  @HttpCode(200)
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: PersonaRespuestaDto })
  desactivar(@Param() params: PersonaIdDto, @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.desactivar(params.id, actor, scope))
  }

  @Put(':id/perfil-participante')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: ParticipanteDto })
  participante(@Param() params: PersonaIdDto, @Body() dto: ParticipanteDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.guardarParticipante(params.id, dto, actor, scope))
  }

  @Delete(':id/perfil-participante')
  @HttpCode(204)
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  async quitarParticipante(@Param() params: PersonaIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.resolver(() => this.gestionar.quitarParticipante(params.id, actor, scope))
  }

  @Put(':id/perfil-voluntario')
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: VoluntarioDto })
  voluntario(@Param() params: PersonaIdDto, @Body() dto: VoluntarioDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.guardarVoluntario(params.id, dto, actor, scope))
  }

  @Post(':id/cargos')
  @Roles('admin', 'presidenta', 'secretaria')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiCreatedResponse({ type: CargoRespuestaDto })
  @ApiNotFoundResponse({ description: 'Persona o cargo no encontrado' })
  cargo(@Param() params: PersonaIdDto, @Body() dto: CargoDto,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.resolver(() => this.gestionar.agregarCargo(params.id, dto, actor, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof PersonaNoEncontrada || error instanceof ReferenciaNoEncontrada) {
        throw new NotFoundException(error.message)
      }
      if (error instanceof PersonaDuplicada) throw new ConflictException(error.message)
      if (error instanceof LimiteRevelacionesAlcanzado) {
        throw new HttpException(error.message, HttpStatus.TOO_MANY_REQUESTS)
      }
      if (error instanceof TerritorioInvalido || error instanceof CatalogoInvalido || error instanceof DniInvalidoError) {
        throw new BadRequestException(error.message)
      }
      throw error
    }
  }
}
