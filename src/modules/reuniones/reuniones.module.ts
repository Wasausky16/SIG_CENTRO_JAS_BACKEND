import { Module } from '@nestjs/common'
import { GestionarReuniones } from './application/gestionar-reuniones.use-case'
import { ReunionRepository } from './application/ports/reunion.repository'
import { ReunionDrizzleRepository } from './infrastructure/reunion.drizzle.repository'
import { ReunionesController } from './presentation/reuniones.controller'

@Module({ controllers: [ReunionesController], providers: [GestionarReuniones,
  { provide: ReunionRepository, useClass: ReunionDrizzleRepository }] })
export class ReunionesModule {}
