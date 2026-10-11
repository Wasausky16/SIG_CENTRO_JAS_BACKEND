import { Module } from '@nestjs/common'
import { CrearEstaca } from './application/crear-estaca.use-case'
import { ListarEstacas } from './application/listar-estacas.use-case'
import { GestionarEstacas } from './application/gestionar-estacas.use-case'
import { EstacaRepository } from './application/ports/estaca.repository'
import { EstacaDrizzleRepository } from './infrastructure/estaca.drizzle.repository'
import { EstacasController } from './presentation/estacas.controller'

// Un módulo = una carpeta autocontenida. Para agregar uno nuevo se copia esta estructura
// y se registra en AppModule; no se toca ningún otro módulo.
@Module({
  controllers: [EstacasController],
  providers: [
    ListarEstacas,
    GestionarEstacas,
    CrearEstaca,
    { provide: EstacaRepository, useClass: EstacaDrizzleRepository }
  ]
})
export class EstacasModule {}
