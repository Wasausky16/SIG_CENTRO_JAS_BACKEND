import { AppsScriptHttpClient } from '../src/modules/integraciones/infrastructure/apps-script.http-client'
import { ProveedorExternoError } from '../src/modules/integraciones/domain/integracion'

const URL_WEB_APP = 'https://script.google.com/macros/s/AKfycbx-sintetico/exec'
const URL_ECO = 'https://script.googleusercontent.com/macros/echo?user_content_key=sintetico'
const PAYLOAD = { clave: 'clave-sintetica', datos: {} } as never

function json(cuerpo: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(cuerpo), { status, headers })
}

describe('AppsScriptHttpClient', () => {
  const original = globalThis.fetch
  afterEach(() => { globalThis.fetch = original })

  it('envía el POST una sola vez y sigue la redirección de Apps Script con GET', async () => {
    const llamadas: Array<{ url: string, method: string }> = []
    globalThis.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      llamadas.push({ url: String(url), method: init?.method ?? 'GET' })
      if (String(url) === URL_WEB_APP) return new Response(null, { status: 302, headers: { location: URL_ECO } })
      // La URL de eco responde 405 si se le reenvía un POST, como hace Google.
      if (init?.method === 'POST') return new Response('', { status: 405 })
      return json({ status: 'success' })
    }) as typeof fetch

    await expect(new AppsScriptHttpClient().enviar(URL_WEB_APP, PAYLOAD)).resolves.toBeUndefined()
    expect(llamadas).toEqual([
      { url: URL_WEB_APP, method: 'POST' },
      { url: URL_ECO, method: 'GET' }
    ])
  })

  it('falla si el script responde con error', async () => {
    globalThis.fetch = jest.fn(async (url: string | URL | Request) =>
      String(url) === URL_WEB_APP
        ? new Response(null, { status: 302, headers: { location: URL_ECO } })
        : json({ status: 'error', message: 'Clave inválida' })) as typeof fetch

    await expect(new AppsScriptHttpClient().enviar(URL_WEB_APP, PAYLOAD)).rejects.toBeInstanceOf(ProveedorExternoError)
  })

  it('no sigue redirecciones hacia hosts ajenos a Google', async () => {
    globalThis.fetch = jest.fn(async () =>
      new Response(null, { status: 302, headers: { location: 'https://ejemplo.invalid/robar' } })) as typeof fetch

    await expect(new AppsScriptHttpClient().enviar(URL_WEB_APP, PAYLOAD)).rejects.toBeInstanceOf(ProveedorExternoError)
    expect(globalThis.fetch).toHaveBeenCalledTimes(1)
  })
})
