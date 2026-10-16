import 'reflect-metadata'
import { sessions, users } from '../../src/database/schema'
import { Clock } from '../../src/modules/auth/application/ports/auth.ports'
import { PurgeSessions, SESSION_RETENTION_MS } from '../../src/modules/auth/application/purge-sessions.use-case'
import { SessionDrizzleRepository } from '../../src/modules/auth/infrastructure/session.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const ahora = new Date('2026-10-16T12:00:00Z')
const reloj: Clock = { now: () => ahora }
const purga = new PurgeSessions(new SessionDrizzleRepository(base.db), reloj)
const hace = (ms: number) => new Date(ahora.getTime() - ms)
const HORA = 60 * 60 * 1000

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function sesiones() {
  const [usuario] = await base.db.insert(users).values({
    email: 'sesiones@example.test', displayName: 'Usuario sintético', passwordHash: 'hash', role: 'admin'
  }).returning()
  const sesion = (token: string, expiresAt: Date, revokedAt: Date | null = null) =>
    ({ userId: usuario.id, tokenHash: `hash-${token}`, expiresAt, revokedAt })
  const filas = await base.db.insert(sessions).values([
    sesion('vigente', new Date(ahora.getTime() + 8 * HORA)),
    sesion('caducada-reciente', hace(HORA)),
    sesion('caducada-antigua', hace(SESSION_RETENTION_MS + HORA)),
    sesion('revocada-reciente', new Date(ahora.getTime() + 8 * HORA), hace(HORA)),
    sesion('revocada-antigua', new Date(ahora.getTime() + 8 * HORA), hace(SESSION_RETENTION_MS + HORA))
  ]).returning()
  return Object.fromEntries(filas.map((f) => [f.tokenHash.replace('hash-', ''), f.id])) as Record<string, string>
}

describe('PurgeSessions (PostgreSQL)', () => {
  it('borra las caducadas y revocadas fuera de la retención y conserva el resto', async () => {
    const s = await sesiones()
    expect(await purga.execute()).toBe(2)
    const quedan = (await base.db.select({ id: sessions.id }).from(sessions)).map((x) => x.id).sort()
    expect(quedan).toEqual([s['vigente'], s['caducada-reciente'], s['revocada-reciente']].sort())
  })

  it('es idempotente: una segunda purga no encuentra nada más que borrar', async () => {
    await sesiones()
    await purga.execute()
    expect(await purga.execute()).toBe(0)
    expect(await base.db.select().from(sessions)).toHaveLength(3)
  })

  it('no toca al usuario dueño de las sesiones', async () => {
    await sesiones()
    await purga.execute()
    expect(await base.db.select().from(users)).toHaveLength(1)
  })
})
