import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { Logger } from '@nestjs/common'
import { z } from 'zod'
import { DomainError } from '../../../common/domain-error'
import { AsistenteNoDisponible, ProveedorIAError, RespuestaIAInvalida, type SalidaExtraccion, type UsoModelo } from '../domain/asistente'
import type { SalidaChat } from '../domain/chat'
import { LlmClient, type EntradaChat, type EntradaExtraccion } from '../application/ports/llm.client'
import { extraerJson } from './json-en-texto'
import { INSTRUCCION_JSON, INSTRUCCION_JSON_CHAT, mensajeChat, mensajeUsuario, PROMPT_CHAT, PROMPT_SISTEMA } from './prompt'

// Forma exacta que el modelo debe devolver; el SDK la valida antes de entregarla.
const EsquemaSalida = z.object({
  resumen: z.string(),
  acuerdos: z.array(z.object({ texto: z.string(), responsable: z.string().nullable(), plazo: z.string().nullable() }))
})

const EsquemaChat = z.object({ respuesta: z.string(), estado: z.string(), sugerencias: z.array(z.string()) })

// Parámetros de una consulta al modelo, comunes a la extracción de acuerdos y al chat.
interface ConsultaLlm<T> {
  esquema: z.ZodType<T>
  modelo: string
  esfuerzo: 'low' | 'medium' | 'high'
  maxTokens: number
  system: string
  instruccionJson: string
  mensajes: Array<{ role: 'user' | 'assistant', content: string }>
  rechazo: string
}

export interface OpcionesAnthropic {
  apiKey: string | undefined
  // Alternativa a apiKey para pasarelas compatibles con Anthropic (se envía como Bearer).
  authToken?: string
  // Dirección de la pasarela; vacía = la API oficial de Anthropic.
  baseUrl?: string
  modelo: string
  // Modelo del chat; si falta se usa `modelo`.
  modeloChat?: string
  esfuerzo: 'low' | 'medium' | 'high'
  timeoutMs?: number
  // Pide el JSON dentro del propio prompt en vez de usar salida estructurada. Por defecto se activa con una pasarela
  // (baseUrl distinta de la oficial), porque no todas respetan `output_config.format`.
  modoJson?: boolean
}

const MAX_TOKENS = 16000
const MAX_TOKENS_CHAT = 2000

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
    const { salida, uso } = await this.consultar({ esquema: EsquemaSalida, modelo: this.opciones.modelo, esfuerzo: this.opciones.esfuerzo,
      maxTokens: MAX_TOKENS, system: PROMPT_SISTEMA, instruccionJson: INSTRUCCION_JSON,
      mensajes: [{ role: 'user', content: mensajeUsuario(entrada) }], rechazo: 'El servicio de IA no pudo procesar estas notas' })
    return { ...salida, uso }
  }

  async conversar(entrada: EntradaChat): Promise<SalidaChat> {
    const historial = entrada.historial.map((t) => ({ role: t.rol === 'usuario' ? 'user' as const : 'assistant' as const, content: t.texto }))
    const { salida, uso } = await this.consultar({ esquema: EsquemaChat, modelo: this.opciones.modeloChat ?? this.opciones.modelo,
      // Preguntas cortas con el contexto ya recuperado: poco razonamiento y respuesta acotada.
      esfuerzo: 'low', maxTokens: MAX_TOKENS_CHAT, system: PROMPT_CHAT, instruccionJson: INSTRUCCION_JSON_CHAT,
      mensajes: [...historial, { role: 'user', content: mensajeChat(entrada) }], rechazo: 'El servicio de IA no pudo responder esa pregunta' })
    return { ...salida, uso }
  }

  // Una sola vía para las dos tareas: API oficial con salida estructurada (el SDK valida el esquema) o, con pasarela,
  // JSON pedido en el prompt y validado con el mismo esquema. Si no cumple, es una respuesta inválida.
  private async consultar<T>(p: ConsultaLlm<T>): Promise<{ salida: T, uso: UsoModelo }> {
    if (!this.cliente) throw new AsistenteNoDisponible('Falta configurar la clave del servicio de IA')
    try {
      return this.modoJson ? await this.viaJson(this.cliente, p) : await this.viaEstructurada(this.cliente, p)
    } catch (error) {
      throw error instanceof DomainError ? error : this.traducir(error)
    }
  }

  private async viaEstructurada<T>(cliente: Anthropic, p: ConsultaLlm<T>): Promise<{ salida: T, uso: UsoModelo }> {
    const respuesta = await cliente.beta.messages.parse({
      model: p.modelo,
      max_tokens: p.maxTokens,
      // Si el modelo declina por política, la API reintenta en el modelo de respaldo; si no hay, devuelve refusal.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: p.esfuerzo, format: zodOutputFormat(p.esquema) },
      system: p.system,
      messages: p.mensajes
    })
    // El modelo que realmente respondió (puede ser el de respaldo): el costo se estima con ese. Los tokens ya se gastaron
    // aunque la respuesta no sirva, así que los errores los llevan.
    const uso = this.uso(respuesta.model, respuesta.usage)
    if (respuesta.stop_reason === 'refusal') throw new ProveedorIAError(p.rechazo, uso)
    // max_tokens: el razonamiento consumió el cupo y la respuesta quedó incompleta.
    if (respuesta.stop_reason === 'max_tokens' || !respuesta.parsed_output) throw new RespuestaIAInvalida(uso)
    return { salida: respuesta.parsed_output as T, uso }
  }

  private async viaJson<T>(cliente: Anthropic, p: ConsultaLlm<T>): Promise<{ salida: T, uso: UsoModelo }> {
    const respuesta = await cliente.messages.create({
      model: p.modelo,
      max_tokens: p.maxTokens,
      output_config: { effort: p.esfuerzo },
      system: `${p.system}

${p.instruccionJson}`,
      messages: p.mensajes
    })
    const uso = this.uso(respuesta.model, respuesta.usage)
    if (respuesta.stop_reason === 'refusal') throw new ProveedorIAError(p.rechazo, uso)
    if (respuesta.stop_reason === 'max_tokens') throw new RespuestaIAInvalida(uso)
    const texto = respuesta.content.flatMap(bloque => (bloque.type === 'text' ? [bloque.text] : [])).join('')
    const valido = p.esquema.safeParse(extraerJson(texto))
    if (!valido.success) throw new RespuestaIAInvalida(uso)
    return { salida: valido.data, uso }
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
