import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { catalogItems } from '../../../database/schema'
import { ordenAlfabetico } from '../../../database/text-search'
import { CatalogoRepository } from '../application/ports/catalogo.repository'
import { type Catalogo, CatalogoDuplicado, type TipoCatalogo } from '../domain/catalogo'

type Fila = typeof catalogItems.$inferSelect
const aDominio = (fila: Fila): Catalogo => ({
  id: fila.id, tipo: fila.kind, etiqueta: fila.label,
  orden: fila.sortOrder, activo: fila.isActive
})

@Injectable()
export class CatalogoDrizzleRepository extends CatalogoRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(tipo?: TipoCatalogo, incluirInactivos = false): Promise<Catalogo[]> {
    const filas = await this.db.select().from(catalogItems)
      .where(and(tipo ? eq(catalogItems.kind, tipo) : undefined,
        incluirInactivos ? undefined : eq(catalogItems.isActive, true)))
      .orderBy(asc(catalogItems.kind), asc(catalogItems.sortOrder), ordenAlfabetico(catalogItems.label))
    return filas.map(aDominio)
  }

  async buscarPorId(id: string): Promise<Catalogo | null> {
    const [fila] = await this.db.select().from(catalogItems).where(eq(catalogItems.id, id)).limit(1)
    return fila ? aDominio(fila) : null
  }

  async buscarPorEtiqueta(tipo: TipoCatalogo, etiqueta: string): Promise<Catalogo | null> {
    const [fila] = await this.db.select().from(catalogItems)
      .where(and(eq(catalogItems.kind, tipo), sql`lower(${catalogItems.label}) = lower(${etiqueta})`)).limit(1)
    return fila ? aDominio(fila) : null
  }

  async crear(datos: { tipo: TipoCatalogo; etiqueta: string; orden?: number }): Promise<Catalogo> {
    try {
      const [fila] = await this.db.insert(catalogItems)
        .values({ kind: datos.tipo, label: datos.etiqueta, sortOrder: datos.orden ?? 0 }).returning()
      return aDominio(fila)
    } catch (error) { this.duplicado(error); throw error }
  }

  async editar(id: string, datos: {
    tipo?: TipoCatalogo; etiqueta?: string; orden?: number; activo?: boolean
  }): Promise<Catalogo | null> {
    try {
      const [fila] = await this.db.update(catalogItems)
        .set({
          ...(datos.tipo !== undefined && { kind: datos.tipo }),
          ...(datos.etiqueta !== undefined && { label: datos.etiqueta }),
          ...(datos.orden !== undefined && { sortOrder: datos.orden }),
          ...(datos.activo !== undefined && { isActive: datos.activo })
        }).where(eq(catalogItems.id, id)).returning()
      return fila ? aDominio(fila) : null
    } catch (error) { this.duplicado(error); throw error }
  }

  private duplicado(error: unknown): void {
    const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
      (error as { cause?: { code?: string } })?.cause?.code
    if (codigo === '23505') {
      throw new CatalogoDuplicado()
    }
  }
}
