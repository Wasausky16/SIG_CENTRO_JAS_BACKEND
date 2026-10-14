import { Module } from '@nestjs/common'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { GestionarTrello } from './application/gestionar-trello.use-case'
import { ConexionRepository } from './application/ports/conexion.repository'
import { TrelloClient } from './application/ports/trello.client'
import { TrelloGateway } from './application/ports/trello.gateway'
import { SincronizarTarjeta } from './application/sincronizar-tarjeta.use-case'
import { TRELLO_ENTORNO, TrelloConexion, type TrelloEntorno } from './application/trello-conexion'
import { ConexionDrizzleRepository } from './infrastructure/conexion.drizzle.repository'
import { TrelloHttpClient } from './infrastructure/trello.http-client'
import { TrelloController } from './presentation/trello.controller'

@Module({
  controllers: [TrelloController],
  providers: [
    GestionarTrello, TrelloConexion,
    { provide: ConexionRepository, useClass: ConexionDrizzleRepository },
    { provide: TrelloClient, useClass: TrelloHttpClient },
    { provide: TrelloGateway, useClass: SincronizarTarjeta },
    {
      provide: TRELLO_ENTORNO,
      inject: [ENV],
      useFactory: (env: Env): TrelloEntorno => ({ apiKey: env.TRELLO_API_KEY, token: env.TRELLO_TOKEN })
    }
  ],
  exports: [TrelloGateway]
})
export class IntegracionesModule {}
