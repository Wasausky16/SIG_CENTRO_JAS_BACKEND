import { Module } from '@nestjs/common'
import { GestionarCatalogos } from './application/gestionar-catalogos.use-case'
import { CatalogoRepository } from './application/ports/catalogo.repository'
import { CatalogoDrizzleRepository } from './infrastructure/catalogo.drizzle.repository'
import { CatalogosController } from './presentation/catalogos.controller'

@Module({
  controllers: [CatalogosController],
  providers: [GestionarCatalogos, { provide: CatalogoRepository, useClass: CatalogoDrizzleRepository }]
})
export class CatalogosModule {}
