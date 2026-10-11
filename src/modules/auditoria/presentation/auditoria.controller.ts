import { Controller, Get, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import { Roles } from '../../auth/presentation/http'
import { AuditLog } from '../application/ports/audit-log'
import { ListaAuditoriaDto, ListarAuditoriaDto } from './auditoria.dto'

@ApiTags('auditoria')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol no permitido' })
@Roles('admin', 'presidenta')
@Controller('auditoria')
export class AuditoriaController {
  constructor(private readonly auditLog: AuditLog) {}

  @Get()
  @ApiOkResponse({ type: ListaAuditoriaDto })
  async listar(@Query() query: ListarAuditoriaDto) {
    const { items, total } = await this.auditLog.listar({
      actorId: query.actorId,
      accion: query.accion,
      entidad: query.entidad,
      desde: query.desde ? new Date(query.desde) : undefined,
      hasta: query.hasta ? new Date(query.hasta) : undefined,
      page: query.page,
      limit: query.limit
    })
    return { items: items.map((item) => ({ ...item, createdAt: item.createdAt.toISOString() })),
      total, page: query.page, limit: query.limit }
  }
}
