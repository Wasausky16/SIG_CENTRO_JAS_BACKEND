import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, Req, Res } from '@nestjs/common'
import { ApiBadRequestResponse, ApiBody, ApiConsumes, ApiCookieAuth, ApiCreatedResponse, ApiForbiddenResponse,
  ApiNoContentResponse, ApiNotFoundResponse, ApiOkResponse, ApiParam, ApiTags,
  ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { GestionarDocumentosAsistencia } from '../application/gestionar-documentos-asistencia'
import { MAX_DOCUMENTO_BYTES } from '../domain/documento-asistencia'
import { DocumentoAsistenciaDto, DocumentoIdDto, EditarDocumentoDto, ListaDocumentosDto, ListarDocumentosDto,
  SubirDocumentoDto } from './documento-asistencia.dto'
import { extraerArchivo } from './multipart-archivo'

const ROLES = ['admin', 'presidenta', 'vicepresidente', 'coordinador'] as const

@ApiTags('asistencia')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller('documentos-asistencia')
export class DocumentosAsistenciaController {
  constructor(private readonly documentos: GestionarDocumentosAsistencia) {}

  @Get()
  @Roles(...ROLES)
  @ApiOkResponse({ type: ListaDocumentosDto })
  listar(@Query() query: ListarDocumentosDto, @CurrentScope() scope: StakeScope) {
    return this.documentos.listar(query, scope)
  }

  @Post()
  @Roles(...ROLES)
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', required: ['documento'], properties: {
    documento: { type: 'string', format: 'binary' } } } })
  @ApiBadRequestResponse({ description: 'Archivo inválido, excede 8 MB o tipo no permitido' })
  @ApiNotFoundResponse({ description: 'Actividad no encontrada' })
  @ApiCreatedResponse({ type: DocumentoAsistenciaDto })
  subir(@Query() query: SubirDocumentoDto, @Req() request: FastifyRequest,
    @CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    const archivo = extraerArchivo(request.body, request.headers['content-type'],
      { campo: 'documento', maxBytes: MAX_DOCUMENTO_BYTES })
    return this.documentos.subir({ actividadId: query.actividadId, datos: archivo.datos, nombre: archivo.nombre,
      totalAsistentesReportados: query.totalAsistentes, observaciones: query.observaciones ?? null }, actor, scope)
  }

  @Get(':id/archivo')
  @Roles(...ROLES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ description: 'Bytes privados del documento (PDF, Excel o imagen)', content: {
    'application/pdf': { schema: { type: 'string', format: 'binary' } },
    'application/vnd.ms-excel': { schema: { type: 'string', format: 'binary' } },
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': { schema: { type: 'string', format: 'binary' } },
    'image/jpeg': { schema: { type: 'string', format: 'binary' } },
    'image/png': { schema: { type: 'string', format: 'binary' } },
    'image/webp': { schema: { type: 'string', format: 'binary' } } } })
  @ApiNotFoundResponse({ description: 'Documento no encontrado' })
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Cache-Control', 'private, no-store')
  async leer(@Param() params: DocumentoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope, @Res() reply: FastifyReply) {
    const documento = await this.documentos.leer(params.id, actor, scope)
    return reply.type(documento.mime)
      .header('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(documento.nombre)}`)
      .send(documento.datos)
  }

  @Patch(':id')
  @Roles(...ROLES)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiOkResponse({ type: DocumentoAsistenciaDto, description: 'Corrige el total de asistentes y las observaciones' })
  @ApiNotFoundResponse({ description: 'Documento no encontrado' })
  actualizar(@Param() params: DocumentoIdDto, @Body() dto: EditarDocumentoDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    return this.documentos.actualizar(params.id, dto, actor, scope)
  }

  @Delete(':id')
  @Roles(...ROLES)
  @HttpCode(204)
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({ description: 'Documento no encontrado' })
  async eliminar(@Param() params: DocumentoIdDto, @CurrentUser() actor: AuthUser,
    @CurrentScope() scope: StakeScope) {
    await this.documentos.eliminar(params.id, actor, scope)
  }
}
