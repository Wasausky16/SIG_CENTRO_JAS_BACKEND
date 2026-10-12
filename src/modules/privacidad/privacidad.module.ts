import { Module } from '@nestjs/common'
import { GestionarPrivacidad } from './application/gestionar-privacidad.use-case'
import { PrivacidadRepository } from './application/ports/privacidad.repository'
import { PrivacidadDrizzleRepository } from './infrastructure/privacidad.drizzle.repository'
import { PrivacidadController } from './presentation/privacidad.controller'

@Module({
  controllers: [PrivacidadController],
  providers: [GestionarPrivacidad, { provide: PrivacidadRepository, useClass: PrivacidadDrizzleRepository }]
})
export class PrivacidadModule {}
