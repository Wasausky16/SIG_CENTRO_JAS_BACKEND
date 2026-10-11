import type { Catalogo, TipoCatalogo } from '../../domain/catalogo'

export abstract class CatalogoRepository {
  abstract listar(tipo?: TipoCatalogo, incluirInactivos?: boolean): Promise<Catalogo[]>
  abstract buscarPorId(id: string): Promise<Catalogo | null>
  abstract buscarPorEtiqueta(tipo: TipoCatalogo, etiqueta: string): Promise<Catalogo | null>
  abstract crear(datos: { tipo: TipoCatalogo; etiqueta: string; orden?: number }): Promise<Catalogo>
  abstract editar(id: string, datos: {
    tipo?: TipoCatalogo; etiqueta?: string; orden?: number; activo?: boolean
  }): Promise<Catalogo | null>
}
