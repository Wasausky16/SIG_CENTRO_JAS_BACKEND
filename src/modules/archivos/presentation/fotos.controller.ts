import { BadRequestException, Controller, Delete, Get, Header, HttpCode, NotFoundException,
  Param, Post, Req, Res } from '@nestjs/common'
import { ApiBadRequestResponse, ApiBody, ApiConsumes, ApiCookieAuth, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarFotos } from '../application/gestionar-fotos'
import { FotoInvalida, FotoNoEncontrada, MAX_FOTO_BYTES, PersonaNoEncontrada } from '../domain/foto'
import { FotoIdDto, FotoRespuestaDto } from './foto.dto'
import { extraerArchivo } from './multipart-archivo'

const EDITORES = ['admin', 'presidenta', 'vicepresidente', 'coordinador'] as const

@ApiTags('personas')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller('personas/:id/foto')
export class FotosController {
  constructor(private readonly fotos: GestionarFotos) {}

  @Post()
  @Roles(...EDITORES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['foto'], properties: {
    foto: { type: 'string', format: 'binary' } } } })
  @ApiBadRequestResponse({ description: 'Archivo inválido, excede 2 MB o tipo no permitido' })
  @ApiOkResponse({ type: FotoRespuestaDto })
  @HttpCode(200)
  subir(@Param() params: FotoIdDto, @Req() request: FastifyRequest,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    const { datos } = extraerArchivo(request.body, request.headers['content-type'], { campo: 'foto', maxBytes: MAX_FOTO_BYTES })
    return this.resolver(() => this.fotos.subir(params.id, datos, actor, scope))
  }

  @Get()
  @Roles(...EDITORES, 'voluntario')
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Bytes privados JPEG, PNG o WebP', content: {
    'image/jpeg': { schema: { type: 'string', format: 'binary' } },
    'image/png': { schema: { type: 'string', format: 'binary' } },
    'image/webp': { schema: { type: 'string', format: 'binary' } } } })
  @ApiNotFoundResponse({ description: 'Persona o foto no encontrada' })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async leer(@Param() params: FotoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope, @Res() reply: FastifyReply) {
    const foto = await this.resolver(() => this.fotos.leer(params.id, actor, scope))
    return reply.type(foto.tipo).send(foto.datos)
  }

  @Delete()
  @Roles(...EDITORES)
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  async eliminar(@Param() params: FotoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.resolver(() => this.fotos.eliminar(params.id, actor, scope))
  }

  private async resolver<T>(accion: () => Promise<T>): Promise<T> {
    try { return await accion() } catch (error) {
      if (error instanceof FotoInvalida) throw new BadRequestException(error.message)
      if (error instanceof FotoNoEncontrada || error instanceof PersonaNoEncontrada) {
        throw new NotFoundException(error.message)
      }
      throw error
    }
  }
}
