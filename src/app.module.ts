import { Module } from '@nestjs/common'
import { APP_FILTER, APP_PIPE } from '@nestjs/core'
import { ZodValidationPipe } from 'nestjs-zod'
import { DomainErrorFilter } from './common/domain-error.filter'
import { AppConfigModule } from './config/config.module'
import { DatabaseModule } from './database/database.module'
import { AuthModule } from './modules/auth/auth.module'
import { ProteccionDatosModule } from './modules/proteccion-datos/proteccion-datos.module'
import { BarriosModule } from './modules/barrios/barrios.module'
import { CatalogosModule } from './modules/catalogos/catalogos.module'
import { EstacasModule } from './modules/estacas/estacas.module'
import { HealthModule } from './modules/health/health.module'
import { UsuariosModule } from './modules/usuarios/usuarios.module'
import { PersonasModule } from './modules/personas/personas.module'
import { AuditoriaModule } from './modules/auditoria/auditoria.module'
import { ActividadesModule } from './modules/actividades/actividades.module'
import { AsistenciaModule } from './modules/asistencia/asistencia.module'
import { FinanzasModule } from './modules/finanzas/finanzas.module'
import { SolicitudesPresupuestoModule } from './modules/solicitudes-presupuesto/solicitudes-presupuesto.module'
import { ProveedoresModule } from './modules/proveedores/proveedores.module'
import { ReunionesModule } from './modules/reuniones/reuniones.module'
import { TareasModule } from './modules/tareas/tareas.module'
import { DashboardModule } from './modules/dashboard/dashboard.module'
import { PrivacidadModule } from './modules/privacidad/privacidad.module'
import { ArchivosModule } from './modules/archivos/archivos.module'
import { IntegracionesModule } from './modules/integraciones/integraciones.module'
import { AsistenteModule } from './modules/asistente/asistente.module'

@Module({
  imports: [
    AppConfigModule,
    DatabaseModule,
    AuditoriaModule,
    HealthModule,
    AuthModule,
    ProteccionDatosModule,
    // Nuevos módulos de negocio se agregan aquí, uno por línea.
    EstacasModule,
    BarriosModule,
    CatalogosModule,
    UsuariosModule,
    PersonasModule,
    ArchivosModule,
    ActividadesModule,
    AsistenciaModule,
    FinanzasModule,
    SolicitudesPresupuestoModule,
    ProveedoresModule,
    ReunionesModule,
    TareasModule,
    DashboardModule,
    PrivacidadModule,
    IntegracionesModule,
    AsistenteModule
  ],
  providers: [
    { provide: APP_PIPE, useClass: ZodValidationPipe },
    { provide: APP_FILTER, useClass: DomainErrorFilter }
  ]
})
export class AppModule {}
