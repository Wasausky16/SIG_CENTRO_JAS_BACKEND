import { Inject, Injectable } from '@nestjs/common'
import { and, eq, isNull } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { people, users } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { FotosPersonaRepository } from '../application/ports/fotos-persona.repository'

@Injectable()
export class FotosPersonaDrizzleRepository extends FotosPersonaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ estacaId: people.stakeId, clave: people.photoKey }).from(people)
      .where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return fila ?? null
  }

  async personaDeUsuario(id: string) {
    const [fila] = await this.db.select({ personaId: users.personId }).from(users)
      .where(eq(users.id, id)).limit(1)
    return fila?.personaId ?? null
  }

  async cambiar(id: string, scope: StakeScope, anterior: string | null, nueva: string | null) {
    const [fila] = await this.db.update(people).set({ photoKey: nueva, updatedAt: new Date() })
      .where(and(eq(people.id, id), stakeFilter(people.stakeId, scope),
        anterior === null ? isNull(people.photoKey) : eq(people.photoKey, anterior)))
      .returning({ id: people.id })
    return Boolean(fila)
  }
}
