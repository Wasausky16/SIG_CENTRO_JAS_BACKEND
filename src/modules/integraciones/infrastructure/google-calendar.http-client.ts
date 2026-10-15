import { Inject, Injectable } from '@nestjs/common'
import { diaSiguiente } from '../domain/ics'
import { type EventoCalendario, ProveedorExternoError, type TokensGoogle, ZONA_HORARIA } from '../domain/integracion'
import { GoogleCalendarClient } from '../application/ports/google-calendar.client'

export const GOOGLE_OAUTH = Symbol('GOOGLE_OAUTH')
export interface GoogleOAuth { clientId: string; clientSecret: string; redirectUri: string }

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'
const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const CAL_API = 'https://www.googleapis.com/calendar/v3'
const SCOPES = ['https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly'].join(' ')
const TIMEOUT_MS = 10_000

@Injectable()
export class GoogleCalendarHttpClient extends GoogleCalendarClient {
  constructor(@Inject(GOOGLE_OAUTH) private readonly oauth: GoogleOAuth) { super() }

  urlAutorizacion(state: string): string {
    const q = new URLSearchParams({ client_id: this.oauth.clientId, redirect_uri: this.oauth.redirectUri,
      response_type: 'code', scope: SCOPES, access_type: 'offline', prompt: 'consent', state })
    return `${AUTH_URL}?${q.toString()}`
  }

  async canjearCodigo(codigo: string): Promise<TokensGoogle> {
    const d = await this.token({ grant_type: 'authorization_code', code: codigo, redirect_uri: this.oauth.redirectUri })
    if (!d.refresh_token) throw new ProveedorExternoError('Google Calendar')
    return { refreshToken: d.refresh_token, accessToken: d.access_token, expiraEn: Date.now() + d.expires_in * 1000 }
  }

  async renovar(refreshToken: string) {
    const d = await this.token({ grant_type: 'refresh_token', refresh_token: refreshToken })
    return { accessToken: d.access_token, expiraEn: Date.now() + d.expires_in * 1000 }
  }

  async calendarioPrincipal(accessToken: string) {
    const c = await this.pedir<{ id?: string }>('GET', `${CAL_API}/users/me/calendarList/primary`, accessToken)
    if (!c.id) throw new ProveedorExternoError('Google Calendar')
    // El id del calendario principal es el correo de la cuenta conectada.
    return { id: c.id, correo: c.id }
  }

  async guardarEvento(accessToken: string, calendarId: string, e: EventoCalendario): Promise<boolean> {
    const base = `${CAL_API}/calendars/${encodeURIComponent(calendarId)}/events`
    const buscar = new URLSearchParams({ privateExtendedProperty: `sigjasClave=${e.clave}` })
    const existentes = await this.pedir<{ items?: { id?: string }[] }>('GET', `${base}?${buscar.toString()}`, accessToken)
    const cuerpo = {
      summary: e.titulo, location: e.lugar ?? '', description: e.descripcion ?? '',
      extendedProperties: { private: { sigjasClave: e.clave } },
      ...(e.conHora
        ? { start: { dateTime: e.desde, timeZone: ZONA_HORARIA }, end: { dateTime: e.hasta ?? e.desde, timeZone: ZONA_HORARIA } }
        : { start: { date: e.desde }, end: { date: diaSiguiente(e.hasta ?? e.desde) } })
    }
    const id = existentes.items?.[0]?.id
    if (id) {
      await this.pedir('PATCH', `${base}/${encodeURIComponent(id)}`, accessToken, cuerpo)
      return true
    }
    await this.pedir('POST', base, accessToken, cuerpo)
    return false
  }

  private async token(parametros: Record<string, string>) {
    const cuerpo = new URLSearchParams({ client_id: this.oauth.clientId, client_secret: this.oauth.clientSecret, ...parametros })
    const d = await this.enviar<{ access_token?: string; refresh_token?: string; expires_in?: number }>(TOKEN_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: cuerpo.toString() })
    if (!d.access_token) throw new ProveedorExternoError('Google Calendar')
    return { access_token: d.access_token, refresh_token: d.refresh_token, expires_in: d.expires_in ?? 3600 }
  }

  private pedir<T>(metodo: string, url: string, accessToken: string, cuerpo?: unknown) {
    return this.enviar<T>(url, { method: metodo, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
      headers: { Authorization: `Bearer ${accessToken}`, Accept: 'application/json',
        ...(cuerpo === undefined ? {} : { 'Content-Type': 'application/json' }) } })
  }

  private async enviar<T>(url: string, init: RequestInit): Promise<T> {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new ProveedorExternoError('Google Calendar')
      return (await res.json()) as T
    } catch {
      // El cuerpo del error puede incluir tokens o datos de la cuenta: no se propaga.
      throw new ProveedorExternoError('Google Calendar')
    }
  }
}
