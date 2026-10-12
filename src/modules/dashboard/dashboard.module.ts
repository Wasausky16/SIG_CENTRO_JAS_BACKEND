import { Module } from '@nestjs/common'
import { ConsultarPanel } from './application/consultar-panel.use-case'
import { PanelRepository } from './application/ports/panel.repository'
import { PanelDrizzleRepository } from './infrastructure/panel.drizzle.repository'
import { DashboardController } from './presentation/dashboard.controller'

@Module({
  controllers: [DashboardController],
  providers: [ConsultarPanel, { provide: PanelRepository, useClass: PanelDrizzleRepository }]
})
export class DashboardModule {}
