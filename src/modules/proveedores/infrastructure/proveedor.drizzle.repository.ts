import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, or } from 'drizzle-orm'
import { contieneTexto, ordenAlfabetico } from '../../../database/text-search'
import { DB, type Database } from '../../../database/database.module'
import { catalogItems, supplierPricingItems, suppliers } from '../../../database/schema'
import { ProveedorRepository, type DatosProveedor, type FiltroProveedores } from '../application/ports/proveedor.repository'
import type { Cotizacion, Proveedor } from '../domain/proveedor'

type Fila = typeof suppliers.$inferSelect
const valores = (d: Partial<DatosProveedor>) => ({
  ...(d.nombre !== undefined && { name: d.nombre }),
  ...(d.contacto !== undefined && { contactPerson: d.contacto }),
  ...(d.telefono !== undefined && { phone: d.telefono }),
  ...(d.correo !== undefined && { email: d.correo }),
  ...(d.categoriaId !== undefined && { categoryId: d.categoriaId }),
  ...(d.direccion !== undefined && { address: d.direccion }),
  ...(d.ruc !== undefined && { taxId: d.ruc }),
  ...(d.calificacion !== undefined && { rating: d.calificacion }),
  ...(d.notas !== undefined && { notes: d.notas })
})

@Injectable()
export class ProveedorDrizzleRepository extends ProveedorRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  private async convertir(f: Fila): Promise<Proveedor> {
    const filas = await this.db.select().from(supplierPricingItems)
      .where(eq(supplierPricingItems.supplierId, f.id))
      .orderBy(asc(supplierPricingItems.position), asc(supplierPricingItems.id))
    return {
      id: f.id, nombre: f.name, contacto: f.contactPerson, telefono: f.phone,
      correo: f.email, categoriaId: f.categoryId, direccion: f.address, ruc: f.taxId,
      calificacion: f.rating, notas: f.notes,
      cotizaciones: filas.map((c) => ({ id: c.id, servicio: c.service, precio: c.price, unidad: c.unit })),
      creadoEn: f.createdAt, actualizadoEn: f.updatedAt
    }
  }

  async listar(f: FiltroProveedores) {
    const where = and(f.categoriaId ? eq(suppliers.categoryId, f.categoriaId) : undefined,
      f.q ? or(contieneTexto(suppliers.name, f.q), contieneTexto(suppliers.contactPerson, f.q)) : undefined)
    const [filas, [conteo]] = await Promise.all([
      this.db.select().from(suppliers).where(where).orderBy(ordenAlfabetico(suppliers.name), asc(suppliers.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(suppliers).where(where)
    ])
    return { items: await Promise.all(filas.map((f) => this.convertir(f))), total: conteo.total }
  }
  async buscar(id: string) {
    const [fila] = await this.db.select().from(suppliers).where(eq(suppliers.id, id)).limit(1)
    return fila ? this.convertir(fila) : null
  }
  async crear(d: DatosProveedor, actorId: string) {
    const [fila] = await this.db.insert(suppliers).values({
      ...valores(d), name: d.nombre, contactPerson: d.contacto, phone: d.telefono, createdBy: actorId
    }).returning()
    return this.convertir(fila)
  }
  async editar(id: string, d: Partial<DatosProveedor>) {
    const [fila] = await this.db.update(suppliers).set({ ...valores(d), updatedAt: new Date() })
      .where(eq(suppliers.id, id)).returning()
    return fila ? this.convertir(fila) : null
  }
  async eliminar(id: string) {
    const [fila] = await this.db.delete(suppliers).where(eq(suppliers.id, id))
      .returning({ id: suppliers.id })
    return Boolean(fila)
  }
  async reemplazarCotizaciones(id: string, items: Omit<Cotizacion, 'id'>[]) {
    const encontrado = await this.db.transaction(async (tx) => {
      const [proveedor] = await tx.select({ id: suppliers.id }).from(suppliers)
        .where(eq(suppliers.id, id)).for('update').limit(1)
      if (!proveedor) return false
      await tx.delete(supplierPricingItems).where(eq(supplierPricingItems.supplierId, id))
      if (items.length) await tx.insert(supplierPricingItems).values(items.map((c, position) => ({
        supplierId: id, service: c.servicio, price: c.precio, unit: c.unidad, position
      })))
      await tx.update(suppliers).set({ updatedAt: new Date() }).where(eq(suppliers.id, id))
      return true
    })
    return encontrado ? this.buscar(id) : null
  }
  async categoriaValida(id: string) {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems).where(and(
      eq(catalogItems.id, id), eq(catalogItems.kind, 'supplier_category'),
      eq(catalogItems.isActive, true)))
    return Boolean(fila)
  }
}
