import {
  BadRequestException, Body, Controller, ForbiddenException, Get, Header, HttpCode, NotFoundException, Param, Patch, Post, Query
} from '@nestjs/common'
import {
  ApiBadRequestResponse, ApiConflictResponse, ApiCookieAuth, ApiCreatedResponse,
  ApiForbiddenResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiQuery,
  ApiTags, ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarUsuarios, type Actor } from '../application/gestionar-usuarios.use-case'
import { AccionNoPermitida, AlcanceInvalido, type Usuario, UsuarioNoEncontrado } from '../domain/usuario'
import {
  CrearUsuarioDto, EditarUsuarioDto, ListaUsuariosDto, ListarUsuariosDto,
  UsuarioCreadoDto, UsuarioDto, UsuarioIdDto
} from './usuarios.dto'

const aRespuesta = (usuario: Usuario) => ({
  ...usuario,
  createdAt: usuario.createdAt.toISOString(),
  updatedAt: usuario.updatedAt.toISOString()
})

@ApiTags('usuarios')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o acción no permitidos' })
@ApiBadRequestResponse({ description: 'Entrada inválida' })
@Roles('admin', 'presidenta', 'secretaria')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly gestionar: GestionarUsuarios) {}

  @Get()
  @ApiQuery({ name: 'page', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Máximo 100' })
  @ApiOkResponse({ type: ListaUsuariosDto })
  async listar(@Query() query: ListarUsuariosDto) {
    const { items, total } = await this.gestionar.listar(query.page, query.limit)
    return { items: items.map(aRespuesta), total, page: query.page, limit: query.limit }
  }

  @Get(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  async obtener(@Param() params: UsuarioIdDto) {
    return this.resolver(async () => aRespuesta(await this.gestionar.obtener(params.id)))
  }

  @Post()
  @ApiCreatedResponse({ type: UsuarioCreadoDto, description: 'La contraseña temporal se muestra una sola vez' })
  @ApiConflictResponse({ description: 'Correo registrado' })
  async crear(@Body() dto: CrearUsuarioDto, @CurrentUser() actor: Actor) {
    return this.resolver(async () => {
      const { usuario, passwordTemporal } = await this.gestionar.crear(actor, dto)
      return { usuario: aRespuesta(usuario), passwordTemporal }
    })
  }

  @Patch(':id')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiConflictResponse({ description: 'Correo registrado o último admin activo' })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  async editar(@Param() params: UsuarioIdDto, @Body() dto: EditarUsuarioDto, @CurrentUser() actor: Actor) {
    return this.resolver(async () => aRespuesta(await this.gestionar.editar(actor, params.id, dto)))
  }

  @Post(':id/desactivar')
  @HttpCode(200)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiConflictResponse({ description: 'Último admin activo' })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  async desactivar(@Param() params: UsuarioIdDto, @CurrentUser() actor: Actor) {
    return this.resolver(async () => aRespuesta(await this.gestionar.cambiarEstado(actor, params.id, false)))
  }

  @Post(':id/activar')
  @HttpCode(200)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UsuarioDto })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  async activar(@Param() params: UsuarioIdDto, @CurrentUser() actor: Actor) {
    return this.resolver(async () => aRespuesta(await this.gestionar.cambiarEstado(actor, params.id, true)))
  }

  @Post(':id/restablecer-password')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Roles('admin')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: UsuarioCreadoDto, description: 'Clave temporal mostrada una sola vez; respuesta sin caché' })
  @ApiNotFoundResponse({ description: 'Usuario no encontrado' })
  async restablecerPassword(@Param() params: UsuarioIdDto, @CurrentUser() actor: Actor) {
    return this.resolver(async () => {
      const { usuario, passwordTemporal } = await this.gestionar.restablecerPassword(actor, params.id)
      return { usuario: aRespuesta(usuario), passwordTemporal }
    })
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof UsuarioNoEncontrado) throw new NotFoundException(error.message)
      if (error instanceof AccionNoPermitida) throw new ForbiddenException(error.message)
      if (error instanceof AlcanceInvalido) throw new BadRequestException(error.message)
      throw error
    }
  }
}
