import { DomainError } from '../../../common/domain-error'

export const TIPOS_CATALOGO = [
  'volunteer_area', 'supplier_category',
  'finance_category', 'activity_type', 'meeting_type', 'subcommittee', 'bank'
] as const
export type TipoCatalogo = typeof TIPOS_CATALOGO[number]
export interface Catalogo {
  id: string
  tipo: TipoCatalogo
  etiqueta: string
  orden: number
  activo: boolean
}
export class CatalogoDuplicado extends DomainError {
  constructor() { super('Ya existe una etiqueta con ese tipo') }
}
export class CatalogoNoEncontrado extends Error {
  constructor() { super('Elemento de catálogo no encontrado') }
}
