import { Module } from '@nestjs/common'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { AnalizarMinuta } from './application/analizar-minuta.use-case'
import { ASISTENTE_CONFIG, type ConfigAsistente } from './application/config'
import { ConversarAsistente } from './application/conversar-asistente.use-case'
import { ConsultarEstado } from './application/consultar-estado.use-case'
import { ConsultarSeguimiento } from './application/consultar-seguimiento.use-case'
import { AsistenteRepository } from './application/ports/asistente.repository'
import { LlmClient } from './application/ports/llm.client'
import { Reloj } from './application/ports/reloj'
import { RegistrarRevision } from './application/registrar-revision.use-case'
import { AnthropicLlmClient } from './infrastructure/anthropic-llm.client'
import { AsistenteDrizzleRepository } from './infrastructure/asistente.drizzle.repository'
import { RelojSistema } from './infrastructure/reloj-sistema'
import { AsistenteController } from './presentation/asistente.controller'

@Module({
  controllers: [AsistenteController],
  providers: [
    AnalizarMinuta, RegistrarRevision, ConsultarSeguimiento, ConsultarEstado, ConversarAsistente,
    { provide: AsistenteRepository, useClass: AsistenteDrizzleRepository },
    { provide: Reloj, useClass: RelojSistema },
    {
      provide: ASISTENTE_CONFIG,
      inject: [ENV],
      useFactory: (env: Env): ConfigAsistente => ({ activo: env.ASISTENTE_ACTIVO, modelo: env.ASISTENTE_MODELO,
        maxCaracteres: env.ASISTENTE_MAX_CARACTERES, cuotaDiaria: env.ASISTENTE_CUOTA_DIARIA,
        topeMensualUsd: env.ASISTENTE_TOPE_MENSUAL_USD, modeloChat: env.ASISTENTE_MODELO_CHAT,
        cuotaChatDiaria: env.ASISTENTE_CUOTA_CHAT_DIARIA })
    },
    {
      provide: LlmClient,
      inject: [ENV],
      useFactory: (env: Env) => new AnthropicLlmClient({ apiKey: env.ANTHROPIC_API_KEY, authToken: env.ANTHROPIC_AUTH_TOKEN,
        baseUrl: env.ANTHROPIC_BASE_URL, modelo: env.ASISTENTE_MODELO, modeloChat: env.ASISTENTE_MODELO_CHAT,
        esfuerzo: env.ASISTENTE_ESFUERZO })
    }
  ]
})
export class AsistenteModule {}
