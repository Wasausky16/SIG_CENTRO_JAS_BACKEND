import { Inject, Injectable } from '@nestjs/common'
import { eq, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { users } from '../../../database/schema'
import { type NewUser, UserRepository } from '../application/ports/auth.ports'
import type { UserRecord } from '../domain/auth.domain'

type Row = typeof users.$inferSelect

const toRecord = (row: Row): UserRecord => ({
  id: row.id,
  email: row.email,
  displayName: row.displayName,
  passwordHash: row.passwordHash,
  role: row.role,
  stakeId: row.stakeId,
  isActive: row.isActive,
  mustChangePassword: row.mustChangePassword,
  failedLoginAttempts: row.failedLoginAttempts,
  lockedUntil: row.lockedUntil,
  lastLoginAt: row.lastLoginAt
})

@Injectable()
export class UserDrizzleRepository extends UserRepository {
  constructor(@Inject(DB) private readonly db: Database) {
    super()
  }

  async findByEmail(email: string) {
    const [row] = await this.db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = lower(${email})`)
      .limit(1)
    return row ? toRecord(row) : null
  }

  async findById(id: string) {
    const [row] = await this.db.select().from(users).where(eq(users.id, id)).limit(1)
    return row ? toRecord(row) : null
  }

  async create(user: NewUser) {
    const [row] = await this.db
      .insert(users)
      .values({
        email: user.email,
        displayName: user.displayName,
        passwordHash: user.passwordHash,
        role: user.role,
        mustChangePassword: user.mustChangePassword
      })
      .returning()
    return toRecord(row)
  }

  async registerFailedLogin(id: string, attempts: number, lockedUntil: Date | null) {
    await this.db
      .update(users)
      .set({ failedLoginAttempts: attempts, lockedUntil, updatedAt: new Date() })
      .where(eq(users.id, id))
  }

  async registerSuccessfulLogin(id: string, at: Date) {
    await this.db
      .update(users)
      .set({ failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: at, updatedAt: at })
      .where(eq(users.id, id))
  }

  async updatePassword(id: string, passwordHash: string) {
    await this.db
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
      .where(eq(users.id, id))
  }

  async updateDisplayName(id: string, displayName: string) {
    await this.db.update(users).set({ displayName, updatedAt: new Date() }).where(eq(users.id, id))
  }
}
