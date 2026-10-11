import { DomainError } from '../../../common/domain-error'

// Entidad de dominio pura: no conoce NestJS, Drizzle ni HTTP.
export interface Estaca {
  id: string
  nombre: string
  creadaEn: Date
}

export class EstacaDuplicadaError extends DomainError {
  constructor(nombre: string) {
    super(`Ya existe una Estaca llamada "${nombre}"`)
  }
}
