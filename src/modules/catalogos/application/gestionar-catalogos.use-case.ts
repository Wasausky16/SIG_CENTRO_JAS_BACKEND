import { Injectable } from '@nestjs/common'
import { CatalogoDuplicado, CatalogoNoEncontrado, type TipoCatalogo } from '../domain/catalogo'
import { CatalogoRepository } from './ports/catalogo.repository'

@Injectable()
export class GestionarCatalogos {
  constructor(private readonly catalogos: CatalogoRepository) {}

  listar(tipo?: TipoCatalogo, incluirInactivos = false) {
    return this.catalogos.listar(tipo, incluirInactivos)
  }

  async crear(datos: { tipo: TipoCatalogo; etiqueta: string; orden?: number }) {
    const etiqueta = datos.etiqueta.trim()
    if (await this.catalogos.buscarPorEtiqueta(datos.tipo, etiqueta)) throw new CatalogoDuplicado()
    return this.catalogos.crear({ ...datos, etiqueta })
  }

  async editar(id: string, datos: {
    tipo?: TipoCatalogo; etiqueta?: string; orden?: number; activo?: boolean
  }) {
    const actual = await this.catalogos.buscarPorId(id)
    if (!actual) throw new CatalogoNoEncontrado()
    const tipo = datos.tipo ?? actual.tipo
    const etiqueta = datos.etiqueta?.trim() ?? actual.etiqueta
    const otro = await this.catalogos.buscarPorEtiqueta(tipo, etiqueta)
    if (otro && otro.id !== id) throw new CatalogoDuplicado()
    return (await this.catalogos.editar(id, { ...datos, etiqueta }))!
  }
}
