import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import { DomainError } from '../../../common/domain-error'
import { AsistenteNoDisponible, ProveedorIAError, RespuestaIAInvalida, type SalidaExtraccion } from '../domain/asistente'
import { LlmClient, type EntradaExtraccion } from '../application/ports/llm.client'
import { extraerJson } from './json-en-texto'
import { INSTRUCCION_JSON, mensajeUsuario, PROMPT_SISTEMA } from './prompt'

// Forma exacta que el modelo debe devolver; el SDK la valida antes de entregarla.
const EsquemaSalida = z.object({
  resumen: z.string(),
  acuerdos: z.array(z.object({ texto: z.string(), responsable: z.string().nullable(), plazo: z.string().nullable() }))
})

export interface OpcionesAnthropic {
  apiKey: string | undefined
  // Alternativa a apiKey para pasarelas compatibles con Anthropic (se envía como Bearer).
  authToken?: string
  // Dirección de la pasarela; vacía = la API oficial de Anthropic.
  baseUrl?: string
  modelo: string
  esfuerzo: 'low' | 'medium' | 'high'
  timeoutMs?: number
  // Pide el JSON dentro del propio prompt en vez de usar salida estructurada. Por defecto se activa con una pasarela
  // (baseUrl distinta de la oficial), porque no todas respetan `output_config.format`.
  modoJson?: boolean
}

const MAX_TOKENS = 16000

export class AnthropicLlmClient extends LlmClient {
  private readonly logger = new Logger(AnthropicLlmClient.name)
  private readonly cliente: Anthropic | null
  private readonly modoJson: boolean

  constructor(private readonly opciones: OpcionesAnthropic, cliente?: Anthropic) {
    super()
    const clave = opciones.apiKey?.trim()
    const token = opciones.authToken?.trim()
    const baseURL = opciones.baseUrl?.trim() || undefined
    const esPasarela = Boolean(baseURL && !/^https:\/\/api\.anthropic\.com\/?$/.test(baseURL))
    this.modoJson = opciones.modoJson ?? esPasarela
    if (!cliente && (clave || token) && baseURL && esPasarela) {
      this.logger.warn(`El asistente usa una pasarela de terceros (${new URL(baseURL).host}): verá todo lo que se le envía. Usa solo datos sintéticos.`)
    }
    // apiKey/authToken en null evitan que el SDK lea otras credenciales del entorno por su cuenta.
    this.cliente = cliente ?? (clave || token
      ? new Anthropic({ apiKey: clave || null, authToken: clave ? null : token, baseURL, timeout: opciones.timeoutMs ?? 90_000, maxRetries: 2 })
      : null)
  }

  disponible() { return this.cliente !== null }

  async extraerAcuerdos(entrada: EntradaExtraccion): Promise<SalidaExtraccion> {
    if (!this.cliente) throw new AsistenteNoDisponible('Falta configurar la clave del servicio de IA')
    try {
      return this.modoJson ? await this.viaJson(this.cliente, entrada) : await this.viaEstructurada(this.cliente, entrada)
    } catch (error) {
      throw error instanceof DomainError ? error : this.traducir(error)
    }
  }

  // API oficial: el SDK obliga al modelo a devolver el esquema y lo valida.
  private async viaEstructurada(cliente: Anthropic, entrada: EntradaExtraccion): Promise<SalidaExtraccion> {
    const respuesta = await cliente.beta.messages.parse({
      model: this.opciones.modelo,
      max_tokens: MAX_TOKENS,
      // Si el modelo declina por política, la API reintenta en el modelo de respaldo; si no hay, devuelve refusal.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: this.opciones.esfuerzo, format: zodOutputFormat(EsquemaSalida) },
      system: PROMPT_SISTEMA,
      messages: [{ role: 'user', content: mensajeUsuario(entrada) }]
    })
    if (respuesta.stop_reason === 'refusal') throw new ProveedorIAError('El servicio de IA no pudo procesar estas notas')
    // max_tokens: el razonamiento consumió el cupo y la respuesta quedó incompleta.
    if (respuesta.stop_reason === 'max_tokens' || !respuesta.parsed_output) throw new RespuestaIAInvalida()
    const { resumen, acuerdos } = respuesta.parsed_output
    // El modelo que realmente respondió (puede ser el de respaldo): el costo se estima con ese.
    return { resumen, acuerdos, uso: this.uso(respuesta.model, respuesta.usage) }
  }

  // Pasarelas: se pide el JSON en el prompt y se valida con el mismo esquema; si no cumple, es una respuesta inválida.
  private async viaJson(cliente: Anthropic, entrada: EntradaExtraccion): Promise<SalidaExtraccion> {
    const respuesta = await cliente.messages.create({
      model: this.opciones.modelo,
      max_tokens: MAX_TOKENS,
      output_config: { effort: this.opciones.esfuerzo },
      system: `${PROMPT_SISTEMA}

${INSTRUCCION_JSON}`,
      messages: [{ role: 'user', content: mensajeUsuario(entrada) }]
    })
    if (respuesta.stop_reason === 'refusal') throw new ProveedorIAError('El servicio de IA no pudo procesar estas notas')
    if (respuesta.stop_reason === 'max_tokens') throw new RespuestaIAInvalida()
    const texto = respuesta.content.flatMap(bloque => (bloque.type === 'text' ? [bloque.text] : [])).join('')
    const valido = EsquemaSalida.safeParse(extraerJson(texto))
    if (!valido.success) throw new RespuestaIAInvalida()
    return { ...valido.data, uso: this.uso(respuesta.model, respuesta.usage) }
  }

  private uso(modelo: string, usage: { input_tokens: number, output_tokens: number, cache_read_input_tokens?: number | null, cache_creation_input_tokens?: number | null }) {
    return { modelo, tokensEntrada: usage.input_tokens, tokensSalida: usage.output_tokens,
      tokensCacheLectura: usage.cache_read_input_tokens ?? 0, tokensCacheEscritura: usage.cache_creation_input_tokens ?? 0 }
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
