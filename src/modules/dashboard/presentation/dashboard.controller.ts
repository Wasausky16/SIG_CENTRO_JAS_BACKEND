import { Controller, Get, Header, Query } from '@nestjs/common'
import { ApiCookieAuth, ApiForbiddenResponse, ApiOkResponse, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { CurrentScope, CurrentUser, Roles } from '../../auth/presentation/http'
import { ConsultarPanel } from '../application/consultar-panel.use-case'
import { ConsultaPlantillaDto, PlantillaDto, ResumenPanelDto } from './dashboard.dto'

// Mismos roles que pueden leer finanzas: el resto ve el panel sin la sección financiera.
const ROLES_FINANZAS = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador']
const LECTORES_PLANTILLA = ['admin', 'presidenta', 'secretaria', 'direccion', 'coordinador'] as const

@ApiTags('dashboard')
@ApiCookieAuth('session')
@ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
@ApiForbiddenResponse({ description: 'Rol o alcance no permitido' })
@Controller()
export class DashboardController {
  constructor(private readonly panel: ConsultarPanel) {}

  @Get('dashboard')
  @ApiOkResponse({ type: ResumenPanelDto })
  resumen(@CurrentUser() actor: AuthUser, @CurrentScope() scope: StakeScope) {
    return this.panel.resumen(scope, ROLES_FINANZAS.includes(actor.role))
  }

  @Get('plantilla')
  @Roles(...LECTORES_PLANTILLA)
  @ApiOkResponse({ type: PlantillaDto })
  plantilla(@Query() query: ConsultaPlantillaDto, @CurrentScope() scope: StakeScope) {
    return this.panel.plantilla(scope, query.page, query.limit)
  }

  @Get('plantilla/exportar.csv')
  @Roles(...LECTORES_PLANTILLA)
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="plantilla-presupuestal.csv"')
  exportar(@CurrentScope() scope: StakeScope) {
    return this.panel.exportar(scope)
  }
}
