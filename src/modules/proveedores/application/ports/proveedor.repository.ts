import type { Cotizacion, Proveedor } from '../../domain/proveedor'

export interface DatosProveedor {
  nombre: string
  contacto: string
  telefono: string
  correo?: string | null
  categoriaId?: string | null
  direccion?: string | null
  ruc?: string | null
  calificacion?: number
  notas?: string | null
}
export interface FiltroProveedores { q?: string; categoriaId?: string; page: number; limit: number }
export abstract class ProveedorRepository {
  abstract listar(filtro: FiltroProveedores): Promise<{ items: Proveedor[]; total: number }>
  abstract buscar(id: string): Promise<Proveedor | null>
  abstract crear(datos: DatosProveedor, actorId: string): Promise<Proveedor>
  abstract editar(id: string, datos: Partial<DatosProveedor>): Promise<Proveedor | null>
  abstract eliminar(id: string): Promise<boolean>
  abstract reemplazarCotizaciones(id: string, items: Omit<Cotizacion, 'id'>[]): Promise<Proveedor | null>
  abstract categoriaValida(id: string): Promise<boolean>
}
