import { GestionarCatalogos } from '../src/modules/catalogos/application/gestionar-catalogos.use-case'
import { CatalogoRepository } from '../src/modules/catalogos/application/ports/catalogo.repository'
import {
  type Catalogo, CatalogoDuplicado, CatalogoNoEncontrado, TIPOS_CATALOGO, type TipoCatalogo
} from '../src/modules/catalogos/domain/catalogo'

class CatalogosEnMemoria extends CatalogoRepository {
  readonly filas: Catalogo[] = []
  async listar(tipo?: TipoCatalogo, incluirInactivos = false) {
    return this.filas.filter((f) => (!tipo || f.tipo === tipo) && (incluirInactivos || f.activo))
  }
  async buscarPorId(id: string) { return this.filas.find((f) => f.id === id) ?? null }
  async buscarPorEtiqueta(tipo: TipoCatalogo, etiqueta: string) {
    return this.filas.find((f) => f.tipo === tipo && f.etiqueta.toLowerCase() === etiqueta.toLowerCase()) ?? null
  }
  async crear(datos: { tipo: TipoCatalogo; etiqueta: string; orden?: number }) {
    const fila = { id: crypto.randomUUID(), tipo: datos.tipo, etiqueta: datos.etiqueta, orden: datos.orden ?? 0, activo: true }
    this.filas.push(fila)
    return fila
  }
  async editar(id: string, datos: { tipo?: TipoCatalogo; etiqueta?: string; orden?: number; activo?: boolean }) {
    const fila = await this.buscarPorId(id)
    if (!fila) return null
    Object.assign(fila, Object.fromEntries(Object.entries(datos).filter(([, v]) => v !== undefined)))
    return fila
  }
}

// El administrador o la presidenta agregan y quitan categorías en todos los tipos (la restricción por rol
// la cubre la matriz de permisos del contrato). Quitar = desactivar: lo ya registrado conserva su categoría.
describe('catálogos editables', () => {
  let gestion: GestionarCatalogos
  beforeEach(() => { gestion = new GestionarCatalogos(new CatalogosEnMemoria()) })

  it.each(TIPOS_CATALOGO)('agrega y quita categorías del tipo %s', async (tipo) => {
    const creada = await gestion.crear({ tipo, etiqueta: '  Categoría nueva  ' })
    expect(creada).toMatchObject({ tipo, etiqueta: 'Categoría nueva', activo: true })
    expect((await gestion.listar(tipo)).map((c) => c.id)).toEqual([creada.id])
    const quitada = await gestion.editar(creada.id, { activo: false })
    expect(quitada.activo).toBe(false)
    expect(await gestion.listar(tipo)).toHaveLength(0)
    expect((await gestion.listar(tipo, true)).map((c) => c.id)).toEqual([creada.id])
    expect((await gestion.editar(creada.id, { activo: true })).activo).toBe(true)
  })

  it('no repite etiquetas dentro de un tipo (sin distinguir mayúsculas) pero sí entre tipos', async () => {
    const taller = await gestion.crear({ tipo: 'activity_type', etiqueta: 'Taller' })
    await expect(gestion.crear({ tipo: 'activity_type', etiqueta: 'TALLER' })).rejects.toBeInstanceOf(CatalogoDuplicado)
    await expect(gestion.crear({ tipo: 'meeting_type', etiqueta: 'Taller' })).resolves.toBeDefined()
    const otra = await gestion.crear({ tipo: 'activity_type', etiqueta: 'Jornada' })
    await expect(gestion.editar(otra.id, { etiqueta: 'taller' })).rejects.toBeInstanceOf(CatalogoDuplicado)
    await expect(gestion.editar(taller.id, { etiqueta: 'Taller', orden: 3 })).resolves.toMatchObject({ orden: 3 })
  })

  it('responde que no existe al editar una categoría inexistente', async () => {
    await expect(gestion.editar(crypto.randomUUID(), { activo: false })).rejects.toBeInstanceOf(CatalogoNoEncontrado)
  })
})
