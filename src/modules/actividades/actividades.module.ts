import { Module } from '@nestjs/common'
import { GestionarActividades } from './application/gestionar-actividades.use-case'
import { ActividadRepository, PersonasVisibles } from './application/ports/actividad.repository'
import { ActividadDrizzleRepository, PersonasVisiblesDrizzle } from './infrastructure/actividad.drizzle.repository'
import { ActividadesController } from './presentation/actividades.controller'

@Module({
  controllers: [ActividadesController],
  providers: [GestionarActividades,
    { provide: ActividadRepository, useClass: ActividadDrizzleRepository },
    { provide: PersonasVisibles, useClass: PersonasVisiblesDrizzle }]
})
export class ActividadesModule {}
