import { Injectable } from '@nestjs/common'
import { AppsScriptClient, type PayloadAppsScript } from '../application/ports/apps-script.client'
import { esUrlAppsScript, ProveedorExternoError } from '../domain/integracion'

const TIMEOUT_MS = 20_000
const MAX_REDIRECCIONES = 3

@Injectable()
export class AppsScriptHttpClient extends AppsScriptClient {
  async enviar(webAppUrl: string, payload: PayloadAppsScript): Promise<void> {
    if (!esUrlAppsScript(webAppUrl)) throw new ProveedorExternoError('Apps Script')
    const cuerpo = JSON.stringify(payload)
    let destino = webAppUrl
    try {
      // El POST ejecuta el script y Apps Script responde 302 hacia script.googleusercontent.com con el resultado:
      // esa URL solo admite GET (con POST responde 405), así que se sigue a mano sin repetir el envío.
      for (let i = 0; i <= MAX_REDIRECCIONES; i++) {
        const res = await fetch(destino, i === 0
          ? { method: 'POST', redirect: 'manual', body: cuerpo,
            headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: AbortSignal.timeout(TIMEOUT_MS) }
          : { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) })
        const siguiente = res.headers.get('location')
        if (res.status >= 300 && res.status < 400 && siguiente) {
          const url = new URL(siguiente, destino)
          if (url.protocol !== 'https:' || !url.hostname.endsWith('.googleusercontent.com') &&
            url.hostname !== 'script.google.com') throw new ProveedorExternoError('Apps Script')
          destino = url.toString()
          continue
        }
        if (!res.ok) throw new ProveedorExternoError('Apps Script')
        const respuesta = (await res.json()) as { status?: string }
        if (respuesta.status !== 'success') throw new ProveedorExternoError('Apps Script')
        return
      }
      throw new ProveedorExternoError('Apps Script')
    } catch (error) {
      if (error instanceof ProveedorExternoError) throw error
      throw new ProveedorExternoError('Apps Script')
    }
  }
}
