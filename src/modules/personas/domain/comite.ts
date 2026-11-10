import { DomainError } from '../../../common/domain-error'

export interface CargoComite {
  id: string
  personaId: string
  nombreCompleto: string
  positionId: string
  cargo: string
  estacaId: string | null
  barrioId: string | null
  // Solo la Presidencia (cargos de Centro) tiene subcomité y cuenta bancaria.
  // Estaca y barrio de la persona en el padrón (no del cargo): dónde se la ubica.
  estacaNombre: string
  barrioNombre: string | null
  subcomiteId: string | null
  subcomite: string | null
  telefono: string | null
  tieneFoto: boolean
  bancoId: string | null
  banco: string | null
  // Máscara con los últimos 4 dígitos; el número completo solo se obtiene revelándolo con motivo.
  cuentaMascara: string | null
  iniciaEn: string | null
  terminaEn: string | null
  activo: boolean
}

export interface PosicionComite {
  id: string
  nombre: string
  alcance: 'centro' | 'estaca' | 'barrio'
  exclusiva: boolean
  // Subcomité al que pertenece el cargo (solo Presidencia); null = cargo general.
  subcomiteId: string | null
  activa: boolean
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
export class CargoDuplicado extends DomainError {
  constructor() { super('Ya existe un cargo con ese nombre') }
}
export class SubcomiteSoloPresidencia extends Error {
  constructor() { super('Solo los cargos de la Presidencia pertenecen a un subcomité') }
}
export class CuentaNoPermitida extends Error {
  constructor() { super('Solo los miembros de la Presidencia registran subcomité y cuenta bancaria') }
}
export class CuentaNoRegistrada extends Error {
  constructor() { super('La persona no tiene cuenta bancaria registrada') }
}
export class CargoOcupado extends DomainError {
  constructor() { super('Ya existe una asignación activa de este cargo en el territorio') }
}
export class CargoTerritorioInvalido extends DomainError {
  constructor() { super('El territorio no corresponde al cargo o a la persona') }
}
