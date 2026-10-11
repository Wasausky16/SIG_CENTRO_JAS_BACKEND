import { Module } from '@nestjs/common'
import { GestionarAsistencia } from './application/gestionar-asistencia.use-case'
import { AsistenciaRepository } from './application/ports/asistencia.repository'
import { AsistenciaDrizzleRepository } from './infrastructure/asistencia.drizzle.repository'
import { AsistenciaController } from './presentation/asistencia.controller'

@Module({
  controllers: [AsistenciaController],
  providers: [GestionarAsistencia,
    { provide: AsistenciaRepository, useClass: AsistenciaDrizzleRepository }]
})
export class AsistenciaModule {}
