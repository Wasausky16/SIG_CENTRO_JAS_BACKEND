import Anthropic from '@anthropic-ai/sdk'
import { Logger } from '@nestjs/common'
import { ProveedorIAError, RespuestaIAInvalida } from '../../src/modules/asistente/domain/asistente'
import { AnthropicLlmClient } from '../../src/modules/asistente/infrastructure/anthropic-llm.client'
import { extraerJson } from '../../src/modules/asistente/infrastructure/json-en-texto'
import { INSTRUCCION_JSON, mensajeUsuario, PROMPT_SISTEMA } from '../../src/modules/asistente/infrastructure/prompt'

const entrada = { tituloReunion: 'Consejo semanal', fechaReunion: '2026-11-15', proximaReunion: '2026-11-22',
  integrantes: ['Ana Condori Vega', 'Luis Tapia Rojas'], minuta: 'Luis enviará el informe para el jueves.' }
const json = JSON.stringify({ resumen: 'Se habló del informe.', acuerdos: [{ texto: 'Enviar el informe', responsable: 'Luis', plazo: '2026-11-19' }] })

// Devuelve el error lanzado; si la llamada no falla, la prueba falla.
async function fallo(llm: AnthropicLlmClient): Promise<Error> {
  try { await llm.extraerAcuerdos(entrada) } catch (error) { return error as Error }
  throw new Error('La llamada debía fallar')
}

describe('extraer JSON de un texto', () => {
  it('lee JSON puro, con bloque de código y con texto alrededor', () => {
    expect(extraerJson('{"a":1}')).toEqual({ a: 1 })
    expect(extraerJson('```json\n{"a":{"b":[1,2]}}\n```')).toEqual({ a: { b: [1, 2] } })
    expect(extraerJson('Aquí va: {"a":"}"} listo')).toEqual({ a: '}' })
  })

  it('devuelve undefined si no hay un JSON legible', () => {
    for (const texto of ['', 'sin json', '{roto', '} {', '{"a":}']) expect(extraerJson(texto)).toBeUndefined()
  })
})

describe('adaptador en modo pasarela (JSON dentro del prompt)', () => {
  const pasarela = { apiKey: undefined, authToken: 'token-sintetico', baseUrl: 'https://pasarela.example.test',
    modelo: 'claude-opus-5-5', esfuerzo: 'medium' as const }
  const conTexto = (texto: string, extra: object = {}) => {
    const create = jest.fn(async () => ({ stop_reason: 'end_turn', model: 'claude-opus-5-5', content: [{ type: 'text', text: texto }],
      usage: { input_tokens: 2500, output_tokens: 140, cache_read_input_tokens: null, cache_creation_input_tokens: null }, ...extra }))
    const parse = jest.fn()
    const cliente = { messages: { create }, beta: { messages: { parse } } } as unknown as Anthropic
    return { llm: new AnthropicLlmClient(pasarela, cliente), create, parse }
  }

  it('usa messages.create con la instrucción de formato y devuelve lo extraído', async () => {
    const { llm, create, parse } = conTexto('```json\n' + json + '\n```')
    const salida = await llm.extraerAcuerdos(entrada)
    expect(salida.acuerdos).toEqual([{ texto: 'Enviar el informe', responsable: 'Luis', plazo: '2026-11-19' }])
    expect(salida.uso).toEqual({ modelo: 'claude-opus-5-5', tokensEntrada: 2500, tokensSalida: 140, tokensCacheLectura: 0, tokensCacheEscritura: 0 })
    const [params] = create.mock.calls[0] as unknown as [{ system: string, output_config: { format?: unknown }, messages: { content: string }[] }]
    expect(params.system).toBe(`${PROMPT_SISTEMA}\n\n${INSTRUCCION_JSON}`)
    expect(params.output_config.format).toBeUndefined()
    expect(params.messages[0].content).toBe(mensajeUsuario(entrada))
    expect(parse).not.toHaveBeenCalled()
  })

  it('rechaza respuestas que no cumplen el esquema, están incompletas o fueron rechazadas', async () => {
    for (const texto of ['Claro, aquí tienes los acuerdos…', '{"resumen":"x"}', '{"resumen":"x","acuerdos":"no-es-lista"}',
      '{"resumen":"x","acuerdos":[{"texto":"a"}]}']) {
      expect(await fallo(conTexto(texto).llm)).toBeInstanceOf(RespuestaIAInvalida)
    }
    expect(await fallo(conTexto(json, { stop_reason: 'max_tokens' }).llm)).toBeInstanceOf(RespuestaIAInvalida)
    expect(await fallo(conTexto('', { stop_reason: 'refusal' }).llm)).toBeInstanceOf(ProveedorIAError)
  })

  it('el modo se puede forzar aunque no haya pasarela', async () => {
    const create = jest.fn(async () => ({ stop_reason: 'end_turn', model: 'm', content: [{ type: 'text', text: json }],
      usage: { input_tokens: 1, output_tokens: 1 } }))
    const cliente = { messages: { create }, beta: { messages: { parse: jest.fn() } } } as unknown as Anthropic
    const llm = new AnthropicLlmClient({ apiKey: 'clave-sintetica', modelo: 'claude-opus-5-5', esfuerzo: 'low', modoJson: true }, cliente)
    expect((await llm.extraerAcuerdos(entrada)).acuerdos).toHaveLength(1)
    expect(create).toHaveBeenCalledTimes(1)
  })
})

describe('credenciales enviadas por la red', () => {
  const mensaje = JSON.stringify({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason: 'end_turn',
    stop_sequence: null, content: [{ type: 'text', text: json }], usage: { input_tokens: 10, output_tokens: 5 } })
  const espiarRed = () => jest.spyOn(globalThis, 'fetch').mockImplementation(async () =>
    new Response(mensaje, { status: 200, headers: { 'content-type': 'application/json' } }))
  const silenciarLog = () => jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined)
  afterEach(() => jest.restoreAllMocks())

  it('con pasarela: el token va a SU dirección, no a Anthropic, y se advierte la privacidad', async () => {
    const advertencia = silenciarLog()
    const red = espiarRed()
    await new AnthropicLlmClient({ apiKey: undefined, authToken: 'token-sintetico', baseUrl: 'https://pasarela.example.test',
      modelo: 'claude-opus-5-5', esfuerzo: 'medium' }).extraerAcuerdos(entrada)
    const [url, init] = red.mock.calls[0] as unknown as [string, RequestInit]
    const cabeceras = new Headers(init.headers)
    expect(String(url)).toBe('https://pasarela.example.test/v1/messages')
    expect(cabeceras.get('authorization')).toBe('Bearer token-sintetico')
    expect(String(url)).not.toContain('anthropic.com')
    expect(advertencia).toHaveBeenCalledWith(expect.stringContaining('pasarela de terceros (pasarela.example.test)'))
  })

  it('con la API oficial: va a api.anthropic.com, con salida estructurada y sin advertencia', async () => {
    const advertencia = silenciarLog()
    const red = espiarRed()
    await new AnthropicLlmClient({ apiKey: 'clave-sintetica', modelo: 'claude-opus-5-5', esfuerzo: 'medium' }).extraerAcuerdos(entrada)
    const [url, init] = red.mock.calls[0] as unknown as [string, RequestInit]
    const cabeceras = new Headers(init.headers)
    expect(String(url)).toMatch(/^https:\/\/api\.anthropic\.com\//)
    expect(cabeceras.get('authorization')).toBe('Bearer clave-sintetica')
    expect(String(init.body)).toContain('json_schema')
    expect(advertencia).not.toHaveBeenCalled()
  })

  it('la dirección oficial escrita a mano no cuenta como pasarela', () => {
    const advertencia = silenciarLog()
    new AnthropicLlmClient({ apiKey: 'clave-sintetica', baseUrl: 'https://api.anthropic.com/', modelo: 'claude-opus-5-5', esfuerzo: 'medium' })
    expect(advertencia).not.toHaveBeenCalled()
  })
})
