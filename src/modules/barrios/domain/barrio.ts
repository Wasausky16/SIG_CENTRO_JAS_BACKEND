import { DomainError } from '../../../common/domain-error'

export interface Barrio {
  id: string
  estacaId: string
  nombre: string
  activo: boolean
  creadoEn: Date
}

export class BarrioDuplicado extends DomainError {
  constructor() { super('Ya existe un barrio con ese nombre en la Estaca') }
}
export class BarrioNoEncontrado extends Error {
  constructor() { super('Barrio no encontrado') }
}
export class EstacaNoDisponible extends DomainError {
  constructor() { super('La Estaca no existe o está desactivada') }
}
