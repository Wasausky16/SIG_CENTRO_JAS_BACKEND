import { Module } from '@nestjs/common'
import { GestionarProveedores } from './application/gestionar-proveedores.use-case'
import { ProveedorRepository } from './application/ports/proveedor.repository'
import { ProveedorDrizzleRepository } from './infrastructure/proveedor.drizzle.repository'
import { ProveedoresController } from './presentation/proveedores.controller'

@Module({
  controllers: [ProveedoresController],
  providers: [GestionarProveedores, { provide: ProveedorRepository, useClass: ProveedorDrizzleRepository }]
})
export class ProveedoresModule {}
