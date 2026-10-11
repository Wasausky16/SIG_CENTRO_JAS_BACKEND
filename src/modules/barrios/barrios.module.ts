import { Module } from '@nestjs/common'
import { GestionarBarrios } from './application/gestionar-barrios.use-case'
import { BarrioRepository } from './application/ports/barrio.repository'
import { BarrioDrizzleRepository } from './infrastructure/barrio.drizzle.repository'
import { BarriosController } from './presentation/barrios.controller'

@Module({
  controllers: [BarriosController],
  providers: [GestionarBarrios, { provide: BarrioRepository, useClass: BarrioDrizzleRepository }]
})
export class BarriosModule {}
