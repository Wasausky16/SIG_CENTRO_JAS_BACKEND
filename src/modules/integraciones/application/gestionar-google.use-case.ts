import { Inject, Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { construirIcs } from '../domain/ics'
import { EstadoOAuthInvalido, IntegracionNoConfigurada, ProveedorExternoError,
  type Conexion, type TokensGoogle } from '../domain/integracion'
import { ConexionRepository } from './ports/conexion.repository'
import { DatosExternosRepository } from './ports/datos-externos.repository'
import { GoogleCalendarClient, OAuthStateSigner } from './ports/google-calendar.client'

export const GOOGLE_ENTORNO = Symbol('GOOGLE_ENTORNO')
export interface GoogleEntorno { clientId?: string; clientSecret?: string }

const MARGEN_MS = 5 * 60 * 1000
const texto = (v: unknown) => (typeof v === 'string' ? v : '')

function leerTokens(c: Conexion | null): TokensGoogle | null {
  if (!c?.secreto) return null
  try {
    const t = JSON.parse(c.secreto) as Partial<TokensGoogle>
    return t.refreshToken ? { refreshToken: t.refreshToken, accessToken: t.accessToken ?? '', expiraEn: t.expiraEn ?? 0 } : null
  } catch { return null }
}

@Injectable()
export class GestionarGoogle {
  constructor(private readonly repo: ConexionRepository, private readonly datos: DatosExternosRepository,
    private readonly cliente: GoogleCalendarClient, private readonly firma: OAuthStateSigner,
    private readonly audit: AuditLog, @Inject(GOOGLE_ENTORNO) private readonly entorno: GoogleEntorno) {}

  async estado() {
    const c = await this.repo.buscar('google', null)
    return { configurada: Boolean(this.entorno.clientId && this.entorno.clientSecret),
      conectada: Boolean(leerTokens(c)), correo: texto(c?.config.correo), calendarioId: texto(c?.config.calendarioId) }
  }

  autorizar(actorId: string) {
    if (!this.entorno.clientId || !this.entorno.clientSecret) throw new IntegracionNoConfigurada('Google Calendar')
    return { url: this.cliente.urlAutorizacion(this.firma.firmar(actorId)) }
  }

  // El state debe pertenecer al usuario con sesión: una autorización iniciada por otro no se acepta.
  async completar(codigo: string, state: string, actorId: string) {
    if (!this.firma.verificar(state, actorId)) throw new EstadoOAuthInvalido()
    const tokens = await this.cliente.canjearCodigo(codigo)
    const calendario = await this.cliente.calendarioPrincipal(tokens.accessToken)
    await this.repo.guardar({ proveedor: 'google', estacaId: null, secreto: JSON.stringify(tokens),
      config: { correo: calendario.correo, calendarioId: calendario.id }, actorId })
    await this.audit.record({ actorUserId: actorId, action: 'integracion.google_conectada', entity: 'integracion' })
  }

  async desconectar(actorId: string) {
    await this.repo.eliminar('google', null)
    await this.audit.record({ actorUserId: actorId, action: 'integracion.google_desconectada', entity: 'integracion' })
  }

  async sincronizar(scope: StakeScope, actorId: string) {
    const conexion = await this.repo.buscar('google', null)
    const tokens = leerTokens(conexion)
    const calendarioId = texto(conexion?.config.calendarioId)
    if (!conexion || !tokens || !calendarioId) throw new IntegracionNoConfigurada('Google Calendar')
    const accessToken = await this.tokenVigente(conexion, tokens, actorId)
    const eventos = await this.datos.eventos(scope)
    let creados = 0
    let actualizados = 0
    let fallidos = 0
    for (const evento of eventos) {
      try {
        if (await this.cliente.guardarEvento(accessToken, calendarioId, evento)) actualizados++
        else creados++
      } catch { fallidos++ }
    }
    // Nunca se informa éxito si nada se pudo escribir.
    if (eventos.length > 0 && creados + actualizados === 0) throw new ProveedorExternoError('Google Calendar')
    await this.audit.record({ actorUserId: actorId, action: 'integracion.google_sincronizada', entity: 'integracion' })
    return { creados, actualizados, fallidos, total: eventos.length }
  }

  async calendarioIcs(scope: StakeScope) {
    return construirIcs(await this.datos.eventos(scope))
  }

  private async tokenVigente(conexion: Conexion, tokens: TokensGoogle, actorId: string) {
    if (tokens.accessToken && tokens.expiraEn > Date.now() + MARGEN_MS) return tokens.accessToken
    const nuevo = await this.cliente.renovar(tokens.refreshToken)
    await this.repo.guardar({ proveedor: 'google', estacaId: null, actorId, config: conexion.config,
      secreto: JSON.stringify({ ...tokens, ...nuevo }) })
    return nuevo.accessToken
  }
}
