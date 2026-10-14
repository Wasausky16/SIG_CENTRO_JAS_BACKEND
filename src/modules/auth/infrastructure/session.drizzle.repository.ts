import { Inject, Injectable } from '@nestjs/common'
import { and, eq, isNull, lt, ne, or } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { sessions } from '../../../database/schema'
import { type NewSession, SessionRepository } from '../application/ports/auth.ports'
import type { SessionRecord } from '../domain/auth.domain'

type Row = typeof sessions.$inferSelect

const toRecord = (row: Row): SessionRecord => ({
  id: row.id,
  userId: row.userId,
  tokenHash: row.tokenHash,
  expiresAt: row.expiresAt,
  lastSeenAt: row.lastSeenAt,
  revokedAt: row.revokedAt
})

@Injectable()
export class SessionDrizzleRepository extends SessionRepository {
  constructor(@Inject(DB) private readonly db: Database) {
    super()
  }

  async create(session: NewSession) {
    const [row] = await this.db.insert(sessions).values(session).returning()
    return toRecord(row)
  }

  async findByTokenHash(tokenHash: string) {
    const [row] = await this.db.select().from(sessions).where(eq(sessions.tokenHash, tokenHash)).limit(1)
    return row ? toRecord(row) : null
  }

  async touch(id: string, lastSeenAt: Date, expiresAt: Date) {
    await this.db.update(sessions).set({ lastSeenAt, expiresAt }).where(eq(sessions.id, id))
  }

  async revoke(id: string, at: Date) {
    await this.db.update(sessions).set({ revokedAt: at }).where(and(eq(sessions.id, id), isNull(sessions.revokedAt)))
  }

  async revokeAllForUser(userId: string, at: Date, exceptSessionId?: string) {
    const conditions = [eq(sessions.userId, userId), isNull(sessions.revokedAt)]
    if (exceptSessionId) conditions.push(ne(sessions.id, exceptSessionId))
    await this.db.update(sessions).set({ revokedAt: at }).where(and(...conditions))
  }

  async purgeInactive(before: Date) {
    const eliminadas = await this.db.delete(sessions)
      .where(or(lt(sessions.expiresAt, before), lt(sessions.revokedAt, before)))
      .returning({ id: sessions.id })
    return eliminadas.length
  }
}
