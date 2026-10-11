import { Module } from '@nestjs/common'
import { GestionarFinanzas } from './application/gestionar-finanzas.use-case'
import { TransaccionRepository } from './application/ports/transaccion.repository'
import { TransaccionDrizzleRepository } from './infrastructure/transaccion.drizzle.repository'
import { FinanzasController } from './presentation/finanzas.controller'

@Module({
  controllers: [FinanzasController],
  providers: [GestionarFinanzas, { provide: TransaccionRepository, useClass: TransaccionDrizzleRepository }]
})
export class FinanzasModule {}
