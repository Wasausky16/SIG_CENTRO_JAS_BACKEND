import { Inject, Injectable } from '@nestjs/common'
import { and, eq, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { stakes, wards } from '../../../database/schema'
import { ordenAlfabetico } from '../../../database/text-search'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { BarrioRepository } from '../application/ports/barrio.repository'
import { type Barrio, BarrioDuplicado } from '../domain/barrio'

type Fila = typeof wards.$inferSelect
const aDominio = (fila: Fila): Barrio => ({
  id: fila.id, estacaId: fila.stakeId, nombre: fila.name,
  activo: fila.isActive, creadoEn: fila.createdAt
})

@Injectable()
export class BarrioDrizzleRepository extends BarrioRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(
    estacaId?: string,
    incluirInactivos = false,
    scope: StakeScope = { kind: 'all' }
  ): Promise<Barrio[]> {
    const filas = await this.db.select({ barrio: wards }).from(wards)
      .innerJoin(stakes, eq(wards.stakeId, stakes.id))
      .where(and(estacaId ? eq(wards.stakeId, estacaId) : undefined, stakeFilter(wards.stakeId, scope),
        incluirInactivos ? undefined : and(eq(wards.isActive, true), eq(stakes.isActive, true))))
      .orderBy(ordenAlfabetico(wards.name))
    return filas.map(({ barrio }) => aDominio(barrio))
  }

  async buscarPorId(id: string): Promise<Barrio | null> {
    const [fila] = await this.db.select().from(wards).where(eq(wards.id, id)).limit(1)
    return fila ? aDominio(fila) : null
  }

  async buscarPorNombre(estacaId: string, nombre: string): Promise<Barrio | null> {
    const [fila] = await this.db.select().from(wards)
      .where(and(eq(wards.stakeId, estacaId), sql`lower(${wards.name}) = lower(${nombre})`)).limit(1)
    return fila ? aDominio(fila) : null
  }

  async estacaActiva(id: string): Promise<boolean> {
    const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
      .where(and(eq(stakes.id, id), eq(stakes.isActive, true))).limit(1)
    return Boolean(fila)
  }

  async crear(datos: { estacaId: string; nombre: string }): Promise<Barrio> {
    try {
      const [fila] = await this.db.insert(wards)
        .values({ stakeId: datos.estacaId, name: datos.nombre }).returning()
      return aDominio(fila)
    } catch (error) { this.duplicado(error); throw error }
  }

  async editar(id: string, datos: { estacaId?: string; nombre?: string }): Promise<Barrio | null> {
    try {
      const [fila] = await this.db.update(wards)
        .set({ ...(datos.estacaId && { stakeId: datos.estacaId }), ...(datos.nombre && { name: datos.nombre }) })
        .where(eq(wards.id, id)).returning()
      return fila ? aDominio(fila) : null
    } catch (error) { this.duplicado(error); throw error }
  }

  async desactivar(id: string): Promise<Barrio | null> {
    const [fila] = await this.db.update(wards).set({ isActive: false })
      .where(eq(wards.id, id)).returning()
    return fila ? aDominio(fila) : null
  }

  private duplicado(error: unknown): void {
    const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (codigo === '23505') {
      throw new BarrioDuplicado()
    }
  }
}
