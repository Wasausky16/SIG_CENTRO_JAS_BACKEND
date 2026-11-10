import { Module } from '@nestjs/common'
import { GestionarSolicitudesPresupuesto } from './application/gestionar-solicitudes-presupuesto.use-case'
import { SolicitudPresupuestoRepository } from './application/ports/solicitud-presupuesto.repository'
import { SolicitudPresupuestoDrizzleRepository } from './infrastructure/solicitud-presupuesto.drizzle.repository'
import { SolicitudesPresupuestoController } from './presentation/solicitudes-presupuesto.controller'

@Module({
  controllers: [SolicitudesPresupuestoController],
  providers: [GestionarSolicitudesPresupuesto,
    { provide: SolicitudPresupuestoRepository, useClass: SolicitudPresupuestoDrizzleRepository }]
})
export class SolicitudesPresupuestoModule {}
