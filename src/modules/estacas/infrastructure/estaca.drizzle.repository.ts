import { Inject, Injectable } from '@nestjs/common'
import { asc, sql } from 'drizzle-orm'
import { EstacaRepository } from '../application/ports/estaca.repository'
import type { Estaca } from '../domain/estaca'
import { DB, type Database } from '../../../database/database.module'
import { stakes } from '../../../database/schema'

type Fila = typeof stakes.$inferSelect

const aDominio = (fila: Fila): Estaca => ({
  id: fila.id,
  codigo: fila.code,
  nombre: fila.name,
  activa: fila.isActive,
  creadaEn: fila.createdAt
})

// Adaptador: implementa el puerto con Drizzle/PostgreSQL.
@Injectable()
export class EstacaDrizzleRepository extends EstacaRepository {
  constructor(@Inject(DB) private readonly db: Database) {
    super()
  }

  async listar(): Promise<Estaca[]> {
    const filas = await this.db.select().from(stakes).orderBy(asc(stakes.name))
    return filas.map(aDominio)
  }

  async buscarPorNombre(nombre: string): Promise<Estaca | null> {
    const [fila] = await this.db
      .select()
      .from(stakes)
      .where(sql`lower(${stakes.name}) = lower(${nombre})`)
      .limit(1)
    return fila ? aDominio(fila) : null
  }

  async buscarPorCodigo(codigo: string): Promise<Estaca | null> {
    const [fila] = await this.db
      .select()
      .from(stakes)
      .where(sql`lower(${stakes.code}) = lower(${codigo})`)
      .limit(1)
    return fila ? aDominio(fila) : null
  }

  async crear(datos: { codigo: string; nombre: string }): Promise<Estaca> {
    const [fila] = await this.db
      .insert(stakes)
      .values({ code: datos.codigo, name: datos.nombre })
      .returning()
    return aDominio(fila)
  }
}
