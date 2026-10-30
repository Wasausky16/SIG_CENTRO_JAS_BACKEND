import 'reflect-metadata'
import { catalogItems, supplierPricingItems, suppliers, users } from '../../src/database/schema'
import { ProveedorDrizzleRepository } from '../../src/modules/proveedores/infrastructure/proveedor.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new ProveedorDrizzleRepository(base.db)

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [catering, imprenta] = await base.db.insert(catalogItems).values([
    { kind: 'supplier_category', label: 'Catering sintético' }, { kind: 'supplier_category', label: 'Imprenta sintética' }
  ]).returning()
  const [inactiva] = await base.db.insert(catalogItems).values({ kind: 'supplier_category', label: 'Inactiva', isActive: false }).returning()
  const [otroTipo] = await base.db.insert(catalogItems).values({ kind: 'finance_category', label: 'No es de proveedores' }).returning()
  const [usuario] = await base.db.insert(users).values({
    email: 'proveedores@example.test', displayName: 'Usuario sintético', passwordHash: 'hash', role: 'admin'
  }).returning()
  const filas = await base.db.insert(suppliers).values([
    { name: 'Ñandú Eventos', contactPerson: 'Lucía Peña', phone: '900000001', categoryId: catering.id },
    { name: 'Zeta Impresos', contactPerson: 'Álvaro Quispe', phone: '900000002', categoryId: imprenta.id },
    { name: 'Alfa Banquetes', contactPerson: 'Rosa Mamani', phone: '900000003', categoryId: catering.id }
  ]).returning()
  const [nandu, zeta, alfa] = filas
  return { catering, imprenta, inactiva, otroTipo, usuario, nandu, zeta, alfa }
}

describe('ProveedorDrizzleRepository (PostgreSQL)', () => {
  it('lista ordenado por nombre y pagina con el total del filtro', async () => {
    const t = await datos()
    const pagina1 = await repo.listar({ page: 1, limit: 2 })
    expect(pagina1.total).toBe(3)
    expect(pagina1.items.map((x) => x.id)).toEqual([t.alfa.id, t.nandu.id])
    expect((await repo.listar({ page: 2, limit: 2 })).items.map((x) => x.id)).toEqual([t.zeta.id])
  })

  it('filtra por categoría y busca en nombre o contacto sin distinguir acentos ni mayúsculas', async () => {
    const t = await datos()
    expect((await repo.listar({ page: 1, limit: 20, categoriaId: t.catering.id })).items.map((x) => x.id))
      .toEqual([t.alfa.id, t.nandu.id])
    expect((await repo.listar({ page: 1, limit: 20, q: 'nandu' })).items.map((x) => x.id)).toEqual([t.nandu.id])
    expect((await repo.listar({ page: 1, limit: 20, q: 'ALVARO' })).items.map((x) => x.id)).toEqual([t.zeta.id])
    expect((await repo.listar({ page: 1, limit: 20, q: 'pena', categoriaId: t.catering.id })).items.map((x) => x.id))
      .toEqual([t.nandu.id])
    expect((await repo.listar({ page: 1, limit: 20, q: 'pena', categoriaId: t.imprenta.id })).total).toBe(0)
    expect((await repo.listar({ page: 1, limit: 20, q: '%' })).total).toBe(0)
  })

  it('reemplaza las cotizaciones por completo y conserva los importes exactos', async () => {
    const t = await datos()
    const primera = await repo.reemplazarCotizaciones(t.alfa.id, [
      { servicio: 'Almuerzo', precio: '12.10', unidad: 'persona' }, { servicio: 'Refrigerio', precio: '0.30', unidad: 'persona' }
    ])
    expect(primera?.cotizaciones.map(({ servicio, precio, unidad }) => ({ servicio, precio, unidad }))).toEqual([
      { servicio: 'Almuerzo', precio: '12.10', unidad: 'persona' }, { servicio: 'Refrigerio', precio: '0.30', unidad: 'persona' }
    ])
    const segunda = await repo.reemplazarCotizaciones(t.alfa.id, [{ servicio: 'Cena', precio: '20.00', unidad: 'persona' }])
    expect(segunda?.cotizaciones.map((c) => c.servicio)).toEqual(['Cena'])
    expect((await repo.reemplazarCotizaciones(t.alfa.id, []))?.cotizaciones).toEqual([])
    expect(await repo.reemplazarCotizaciones(crypto.randomUUID(), [])).toBeNull()
  })

  it('no mezcla las cotizaciones de un proveedor con las de otro', async () => {
    const t = await datos()
    await repo.reemplazarCotizaciones(t.alfa.id, [{ servicio: 'Almuerzo', precio: '10.00', unidad: 'persona' }])
    await repo.reemplazarCotizaciones(t.zeta.id, [{ servicio: 'Volantes', precio: '0.05', unidad: 'unidad' }])
    await repo.reemplazarCotizaciones(t.alfa.id, [])
    expect((await repo.buscar(t.zeta.id))?.cotizaciones.map((c) => c.servicio)).toEqual(['Volantes'])
  })

  it('al borrar un proveedor se borran sus cotizaciones y no las de los demás', async () => {
    const t = await datos()
    await repo.reemplazarCotizaciones(t.alfa.id, [{ servicio: 'Almuerzo', precio: '10.00', unidad: 'persona' }])
    await repo.reemplazarCotizaciones(t.zeta.id, [{ servicio: 'Volantes', precio: '0.05', unidad: 'unidad' }])
    expect(await repo.eliminar(t.alfa.id)).toBe(true)
    expect(await repo.eliminar(t.alfa.id)).toBe(false)
    expect(await repo.buscar(t.alfa.id)).toBeNull()
    expect((await base.db.select().from(supplierPricingItems)).map((c) => c.service)).toEqual(['Volantes'])
  })

  it('edita solo los campos enviados y refresca la fecha de actualización', async () => {
    const t = await datos()
    const antes = (await repo.buscar(t.alfa.id))!
    const editado = await repo.editar(t.alfa.id, { telefono: '911111111', notas: null })
    expect(editado).toMatchObject({ nombre: 'Alfa Banquetes', contacto: 'Rosa Mamani', telefono: '911111111', notas: null })
    // La fecha de alta la pone el reloj de PostgreSQL (Docker) y la de edición el de Node: se tolera desfase entre relojes.
    expect(editado!.actualizadoEn.getTime()).toBeGreaterThanOrEqual(antes.actualizadoEn.getTime() - 5000)
    expect(await repo.editar(crypto.randomUUID(), { telefono: '911111111' })).toBeNull()
  })

  it('solo acepta categorías activas del tipo proveedor', async () => {
    const t = await datos()
    expect(await repo.categoriaValida(t.catering.id)).toBe(true)
    expect(await repo.categoriaValida(t.inactiva.id)).toBe(false)
    expect(await repo.categoriaValida(t.otroTipo.id)).toBe(false)
    expect(await repo.categoriaValida(crypto.randomUUID())).toBe(false)
  })
})
