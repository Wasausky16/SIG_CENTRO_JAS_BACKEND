import { Inject, Injectable } from '@nestjs/common'
import { and, eq, sql } from 'drizzle-orm'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { EstacaRepository } from '../application/ports/estaca.repository'
import { type Estaca, EstacaDuplicadaError } from '../domain/estaca'
import { DB, type Database } from '../../../database/database.module'
import { stakes } from '../../../database/schema'
import { ordenAlfabetico } from '../../../database/text-search'
import { stakeFilter } from '../../../database/stake-scope'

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

  async listar(incluirInactivas = false, scope: StakeScope = { kind: 'all' }): Promise<Estaca[]> {
    const filas = await this.db.select().from(stakes)
      .where(and(incluirInactivas ? undefined : eq(stakes.isActive, true), stakeFilter(stakes.id, scope)))
      .orderBy(ordenAlfabetico(stakes.name))
    return filas.map(aDominio)
  }

  async buscarPorId(id: string): Promise<Estaca | null> {
    const [fila] = await this.db.select().from(stakes).where(eq(stakes.id, id)).limit(1)
    return fila ? aDominio(fila) : null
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
    try {
      const [fila] = await this.db.insert(stakes)
        .values({ code: datos.codigo, name: datos.nombre }).returning()
      return aDominio(fila)
    } catch (error) { this.duplicado(error); throw error }
  }

  async editar(id: string, datos: { codigo?: string; nombre?: string }): Promise<Estaca | null> {
    try {
      const [fila] = await this.db.update(stakes)
        .set({ ...(datos.codigo && { code: datos.codigo }), ...(datos.nombre && { name: datos.nombre }), updatedAt: new Date() })
        .where(eq(stakes.id, id)).returning()
      return fila ? aDominio(fila) : null
    } catch (error) { this.duplicado(error); throw error }
  }

  async desactivar(id: string): Promise<Estaca | null> {
    const [fila] = await this.db.update(stakes).set({ isActive: false, updatedAt: new Date() })
      .where(eq(stakes.id, id)).returning()
    return fila ? aDominio(fila) : null
  }

  private duplicado(error: unknown): void {
    const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (codigo === '23505') {
      throw new EstacaDuplicadaError('nombre o código')
    }
  }
}
