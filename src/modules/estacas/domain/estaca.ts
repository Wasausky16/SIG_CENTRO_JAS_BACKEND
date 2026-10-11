import { DomainError } from '../../../common/domain-error'

// Entidad de dominio pura: no conoce NestJS, Drizzle ni HTTP.
export interface Estaca {
  id: string
  codigo: string
  nombre: string
  activa: boolean
  creadaEn: Date
}

export class EstacaDuplicadaError extends DomainError {
  constructor(valor: string) {
    super(`Ya existe una Estaca con el nombre o código "${valor}"`)
  }
}

export class EstacaNoEncontrada extends Error {
  constructor() { super('Estaca no encontrada') }
}
