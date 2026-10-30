import { DomainError } from '../../../common/domain-error'

export interface CargoComite {
  id: string
  personaId: string
  nombreCompleto: string
  positionId: string
  cargo: string
  estacaId: string | null
  barrioId: string | null
  iniciaEn: string | null
  terminaEn: string | null
  activo: boolean
}

export interface PosicionComite {
  id: string
  nombre: string
  alcance: 'centro' | 'estaca' | 'barrio'
  exclusiva: boolean
}

export class CargoNoEncontrado extends Error {
  constructor() { super('Cargo no encontrado') }
}
export class DocumentoRequerido extends Error {
  constructor() { super('Un cargo de la Presidencia requiere el documento de la persona') }
}
export class DocumentoNoPermitido extends Error {
  constructor() { super('Solo los miembros de la Presidencia registran documento') }
}
export class CargoOcupado extends DomainError {
  constructor() { super('Ya existe una asignación activa de este cargo en el territorio') }
}
export class CargoTerritorioInvalido extends DomainError {
  constructor() { super('El territorio no corresponde al cargo o a la persona') }
}
