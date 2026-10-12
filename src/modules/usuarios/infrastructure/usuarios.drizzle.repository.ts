import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, isNull, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { sessions, users } from '../../../database/schema'
import {
  type CambiosUsuario, type NuevoUsuario, UsuariosRepository
} from '../application/ports/usuarios.repository'
import { AlcanceInvalido, CorreoDuplicado, UltimoAdminActivo, type Usuario } from '../domain/usuario'

type Fila = typeof users.$inferSelect

// Selección explícita: ningún resultado del módulo expone passwordHash.
const aUsuario = (fila: Fila): Usuario => ({
  id: fila.id,
  email: fila.email,
  displayName: fila.displayName,
  role: fila.role,
  stakeId: fila.stakeId,
  isActive: fila.isActive,
  mustChangePassword: fila.mustChangePassword,
  createdAt: fila.createdAt,
  updatedAt: fila.updatedAt
})

function traducirCorreoDuplicado(error: unknown): never {
  const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code
  if (codigo === '23505') throw new CorreoDuplicado()
  if (codigo === '23503') throw new AlcanceInvalido('La Estaca indicada no existe')
  throw error
}

@Injectable()
export class UsuariosDrizzleRepository extends UsuariosRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(page: number, limit: number) {
    const [filas, [conteo]] = await Promise.all([
      this.db.select().from(users).orderBy(asc(users.email), asc(users.id)).limit(limit).offset((page - 1) * limit),
      this.db.select({ total: count() }).from(users)
    ])
    return { items: filas.map(aUsuario), total: conteo.total }
  }

  async buscarPorId(id: string) {
    const [fila] = await this.db.select().from(users).where(eq(users.id, id)).limit(1)
    return fila ? aUsuario(fila) : null
  }

  async buscarPorCorreo(email: string) {
    const [fila] = await this.db.select().from(users)
      .where(sql`lower(${users.email}) = lower(${email})`).limit(1)
    return fila ? aUsuario(fila) : null
  }

  async crear(nuevo: NuevoUsuario) {
    try {
      const [fila] = await this.db.insert(users).values({
        ...nuevo, mustChangePassword: true
      }).returning()
      return aUsuario(fila)
    } catch (error) { traducirCorreoDuplicado(error) }
  }

  async editar(id: string, cambios: CambiosUsuario) {
    try {
      return await this.db.transaction(async (tx) => {
        // Serializa las decisiones que podrían dejar al sistema sin admin.
        await tx.select({ id: users.id }).from(users)
          .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
          .orderBy(asc(users.id)).for('update')
        const [actual] = await tx.select().from(users).where(eq(users.id, id)).for('update').limit(1)
        if (!actual) return null
        if (actual.isActive && actual.role === 'admin' && cambios.role && cambios.role !== 'admin') {
          const [resultado] = await tx.select({ total: count() }).from(users)
            .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
          if (resultado.total <= 1) throw new UltimoAdminActivo()
        }
        const [fila] = await tx.update(users).set({ ...cambios, updatedAt: new Date() })
          .where(eq(users.id, id)).returning()
        const cambioAlcance = (cambios.role && cambios.role !== actual.role) ||
          (cambios.stakeId !== undefined && cambios.stakeId !== actual.stakeId)
        if (cambioAlcance) {
          await tx.update(sessions).set({ revokedAt: new Date() })
            .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)))
        }
        return aUsuario(fila)
      })
    } catch (error) { traducirCorreoDuplicado(error) }
  }

  async cambiarEstado(id: string, activo: boolean) {
    return this.db.transaction(async (tx) => {
      await tx.select({ id: users.id }).from(users)
        .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
        .orderBy(asc(users.id)).for('update')
      const [actual] = await tx.select().from(users).where(eq(users.id, id)).for('update').limit(1)
      if (!actual) return null
      if (!activo && actual.isActive && actual.role === 'admin') {
        const [resultado] = await tx.select({ total: count() }).from(users)
          .where(and(eq(users.role, 'admin'), eq(users.isActive, true)))
        if (resultado.total <= 1) throw new UltimoAdminActivo()
      }
      const [fila] = await tx.update(users).set({ isActive: activo, updatedAt: new Date() })
        .where(eq(users.id, id)).returning()
      if (!activo) {
        await tx.update(sessions).set({ revokedAt: new Date() })
          .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)))
      }
      return aUsuario(fila)
    })
  }

  async restablecerPassword(id: string, passwordHash: string) {
    return this.db.transaction(async (tx) => {
      const [fila] = await tx.update(users).set({
        passwordHash, mustChangePassword: true, failedLoginAttempts: 0,
        lockedUntil: null, updatedAt: new Date()
      }).where(eq(users.id, id)).returning()
      if (!fila) return null
      await tx.update(sessions).set({ revokedAt: new Date() })
        .where(and(eq(sessions.userId, id), isNull(sessions.revokedAt)))
      return aUsuario(fila)
    })
  }
}
