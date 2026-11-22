import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import { AsistenteNoDisponible, ProveedorIAError, RespuestaIAInvalida, type SalidaExtraccion } from '../domain/asistente'
import { LlmClient, type EntradaExtraccion } from '../application/ports/llm.client'
import { mensajeUsuario, PROMPT_SISTEMA } from './prompt'

// Forma exacta que el modelo debe devolver; el SDK la valida antes de entregarla.
const EsquemaSalida = z.object({
  resumen: z.string(),
  acuerdos: z.array(z.object({ texto: z.string(), responsable: z.string().nullable(), plazo: z.string().nullable() }))
})

export interface OpcionesAnthropic {
  apiKey: string | undefined
  modelo: string
  esfuerzo: 'low' | 'medium' | 'high'
  timeoutMs?: number
}

const MAX_TOKENS = 16000

export class AnthropicLlmClient extends LlmClient {
  private readonly logger = new Logger(AnthropicLlmClient.name)
  private readonly cliente: Anthropic | null

  constructor(private readonly opciones: OpcionesAnthropic, cliente?: Anthropic) {
    super()
    const clave = opciones.apiKey?.trim()
    this.cliente = cliente ?? (clave ? new Anthropic({ apiKey: clave, timeout: opciones.timeoutMs ?? 90_000, maxRetries: 2 }) : null)
  }

  disponible() { return this.cliente !== null }

  async extraerAcuerdos(entrada: EntradaExtraccion): Promise<SalidaExtraccion> {
    if (!this.cliente) throw new AsistenteNoDisponible('Falta configurar la clave del servicio de IA')
    let respuesta
    try {
      respuesta = await this.cliente.beta.messages.parse({
        model: this.opciones.modelo,
        max_tokens: MAX_TOKENS,
        // Si el modelo declina por política, la API reintenta en el modelo de respaldo; si no hay, devuelve refusal.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: this.opciones.esfuerzo, format: zodOutputFormat(EsquemaSalida) },
        system: PROMPT_SISTEMA,
        messages: [{ role: 'user', content: mensajeUsuario(entrada) }]
      })
    } catch (error) {
      throw this.traducir(error)
    }
    if (respuesta.stop_reason === 'refusal') throw new ProveedorIAError('El servicio de IA no pudo procesar estas notas')
    // max_tokens: el razonamiento consumió el cupo y la respuesta quedó incompleta.
    if (respuesta.stop_reason === 'max_tokens' || !respuesta.parsed_output) throw new RespuestaIAInvalida()
    const { resumen, acuerdos } = respuesta.parsed_output
    return { resumen, acuerdos, uso: {
      // El modelo que realmente respondió (puede ser el de respaldo): el costo se estima con ese.
      modelo: respuesta.model,
      tokensEntrada: respuesta.usage.input_tokens,
      tokensSalida: respuesta.usage.output_tokens,
      tokensCacheLectura: respuesta.usage.cache_read_input_tokens ?? 0,
      tokensCacheEscritura: respuesta.usage.cache_creation_input_tokens ?? 0
    } }
  }

  // Nunca se copia el cuerpo del error ni las notas: solo el estado HTTP y el id de la petición.
  private traducir(error: unknown): ProveedorIAError {
    if (error instanceof Anthropic.APIError) {
      this.logger.warn(`Fallo del servicio de IA: estado ${error.status ?? 'sin respuesta'} (petición ${error.requestID ?? 'desconocida'})`)
      if (error.status === 401 || error.status === 403) {
        return new ProveedorIAError('El servicio de IA rechazó las credenciales. Avisa al administrador.')
      }
      if (error.status === 429) return new ProveedorIAError('El servicio de IA está saturado. Intenta de nuevo en unos minutos.')
    } else {
      this.logger.warn('Fallo inesperado al llamar al servicio de IA')
    }
    return new ProveedorIAError()
  }
}
