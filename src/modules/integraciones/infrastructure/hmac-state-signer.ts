import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { Env } from '../../../config/env'
import { OAuthStateSigner } from '../application/ports/google-calendar.client'

const VIGENCIA_MS = 10 * 60 * 1000

export class HmacStateSigner extends OAuthStateSigner {
  private readonly secreto: string

  constructor(env: Pick<Env, 'SESSION_SECRET'>) {
    super()
    this.secreto = `oauth-state:${env.SESSION_SECRET}`
  }

  firmar(usuarioId: string): string {
    const cuerpo = Buffer.from(JSON.stringify({ u: usuarioId, e: Date.now() + VIGENCIA_MS,
      n: randomBytes(12).toString('base64url') })).toString('base64url')
    return `${cuerpo}.${this.mac(cuerpo)}`
  }

  verificar(state: string, usuarioId: string): boolean {
    const [cuerpo, firma] = state.split('.')
    if (!cuerpo || !firma) return false
    const esperada = Buffer.from(this.mac(cuerpo))
    const recibida = Buffer.from(firma)
    if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return false
    try {
      const datos = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8')) as { u?: string; e?: number }
      return datos.u === usuarioId && typeof datos.e === 'number' && datos.e > Date.now()
    } catch { return false }
  }

  private mac(cuerpo: string) {
    return createHmac('sha256', this.secreto).update(cuerpo).digest('base64url')
  }
}
