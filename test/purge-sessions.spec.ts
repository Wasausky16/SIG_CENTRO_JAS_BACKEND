import { PurgeSessions, SESSION_RETENTION_MS } from '../src/modules/auth/application/purge-sessions.use-case'
import { Clock } from '../src/modules/auth/application/ports/auth.ports'
import { InMemorySessions } from './support/in-memory-auth'

const AHORA = new Date('2026-10-14T12:00:00Z')
const hace = (ms: number) => new Date(AHORA.getTime() - ms)
const HORA = 60 * 60 * 1000

class RelojFijo extends Clock {
  now() {
    return AHORA
  }
}

describe('PurgeSessions', () => {
  it('elimina sesiones caducadas o revocadas fuera de retención y conserva el resto', async () => {
    const sesiones = new InMemorySessions()
    const crear = async (expiresAt: Date, revokedAt: Date | null = null) => {
      const s = await sesiones.create({ userId: crypto.randomUUID(), tokenHash: crypto.randomUUID(), expiresAt, ip: null, userAgent: null })
      s.revokedAt = revokedAt
      return s.id
    }
    const vigente = await crear(new Date(AHORA.getTime() + HORA))
    const caducadaReciente = await crear(hace(HORA))
    const caducadaAntigua = await crear(hace(SESSION_RETENTION_MS + HORA))
    const revocadaReciente = await crear(new Date(AHORA.getTime() + HORA), hace(HORA))
    const revocadaAntigua = await crear(new Date(AHORA.getTime() + HORA), hace(SESSION_RETENTION_MS + HORA))

    const eliminadas = await new PurgeSessions(sesiones, new RelojFijo()).execute()

    expect(eliminadas).toBe(2)
    expect([...sesiones.items.keys()].sort()).toEqual(
      [vigente, caducadaReciente, revocadaReciente].sort()
    )
    expect(sesiones.items.has(caducadaAntigua)).toBe(false)
    expect(sesiones.items.has(revocadaAntigua)).toBe(false)
  })
})
