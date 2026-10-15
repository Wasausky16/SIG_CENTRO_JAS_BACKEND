import { Module } from '@nestjs/common'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { GestionarAppsScript } from './application/gestionar-apps-script.use-case'
import { GOOGLE_ENTORNO, GestionarGoogle, type GoogleEntorno } from './application/gestionar-google.use-case'
import { GestionarTrello } from './application/gestionar-trello.use-case'
import { AppsScriptClient } from './application/ports/apps-script.client'
import { ConexionRepository } from './application/ports/conexion.repository'
import { DatosExternosRepository } from './application/ports/datos-externos.repository'
import { GoogleCalendarClient, OAuthStateSigner } from './application/ports/google-calendar.client'
import { TrelloClient } from './application/ports/trello.client'
import { TrelloGateway } from './application/ports/trello.gateway'
import { SincronizarTarjeta } from './application/sincronizar-tarjeta.use-case'
import { TRELLO_ENTORNO, TrelloConexion, type TrelloEntorno } from './application/trello-conexion'
import { AppsScriptHttpClient } from './infrastructure/apps-script.http-client'
import { ConexionDrizzleRepository } from './infrastructure/conexion.drizzle.repository'
import { DatosExternosDrizzleRepository } from './infrastructure/datos-externos.drizzle.repository'
import { GOOGLE_OAUTH, GoogleCalendarHttpClient, type GoogleOAuth } from './infrastructure/google-calendar.http-client'
import { HmacStateSigner } from './infrastructure/hmac-state-signer'
import { TrelloHttpClient } from './infrastructure/trello.http-client'
import { AppsScriptController } from './presentation/apps-script.controller'
import { FRONTEND_URL, GoogleController } from './presentation/google.controller'
import { TrelloController } from './presentation/trello.controller'

@Module({
  controllers: [TrelloController, AppsScriptController, GoogleController],
  providers: [
    GestionarTrello, GestionarAppsScript, GestionarGoogle, TrelloConexion,
    { provide: ConexionRepository, useClass: ConexionDrizzleRepository },
    { provide: DatosExternosRepository, useClass: DatosExternosDrizzleRepository },
    { provide: TrelloClient, useClass: TrelloHttpClient },
    { provide: TrelloGateway, useClass: SincronizarTarjeta },
    { provide: AppsScriptClient, useClass: AppsScriptHttpClient },
    { provide: GoogleCalendarClient, useClass: GoogleCalendarHttpClient },
    {
      provide: OAuthStateSigner,
      inject: [ENV],
      useFactory: (env: Env): OAuthStateSigner => new HmacStateSigner(env)
    },
    {
      provide: TRELLO_ENTORNO,
      inject: [ENV],
      useFactory: (env: Env): TrelloEntorno => ({ apiKey: env.TRELLO_API_KEY, token: env.TRELLO_TOKEN })
    },
    {
      provide: GOOGLE_ENTORNO,
      inject: [ENV],
      useFactory: (env: Env): GoogleEntorno => ({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET })
    },
    {
      provide: GOOGLE_OAUTH,
      inject: [ENV],
      useFactory: (env: Env): GoogleOAuth => ({
        clientId: env.GOOGLE_CLIENT_ID ?? '',
        clientSecret: env.GOOGLE_CLIENT_SECRET ?? '',
        redirectUri: env.GOOGLE_REDIRECT_URI ?? `${env.APP_PUBLIC_URL}/api/v1/integraciones/google/callback`
      })
    },
    { provide: FRONTEND_URL, inject: [ENV], useFactory: (env: Env) => env.FRONTEND_URL }
  ],
  exports: [TrelloGateway]
})
export class IntegracionesModule {}
