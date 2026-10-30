export interface Persona {
  id: string
  nombreCompleto: string
  // El documento solo existe para miembros de la Presidencia; el resto de personas lo tiene en null.
  tipoDocumento: 'DNI' | 'CE' | 'PASAPORTE' | null
  dniCifrado: string | null
  dniIndice: string | null
  telefono: string | null
  correo: string | null
  fechaNacimiento: string | null
  direccion: string | null
  fotoClave: string | null
  contactoEmergenciaNombre: string | null
  contactoEmergenciaTelefono: string | null
  estacaId: string
  barrioId: string | null
  notas: string | null
  activo: boolean
  creadoEn: Date
  actualizadoEn: Date
}

export interface PerfilParticipante { estado: 'Activo' | 'Menos Activo' | 'Investigador' | 'Nuevo Ingreso' | 'Graduado'; talentos: string[] | null }
export interface PerfilVoluntario {
  areaId: string | null
  rolId: string | null
  estado: 'Activo' | 'En Pausa' | 'Inactivo'
  habilidades: string[] | null
  disponibilidad: string | null
  ingresoEn: string | null
}
export interface Cargo {
  id: string
  positionId: string
  estacaId: string | null
  barrioId: string | null
  iniciaEn: string | null
  terminaEn: string | null
  activo: boolean
}

export class PersonaDuplicada extends Error {
  constructor() { super('El documento ya está registrado') }
}
export class DocumentoNoRegistrado extends Error {
  constructor() { super('La persona no tiene documento registrado') }
}
export class PersonaNoEncontrada extends Error {
  constructor() { super('Persona no encontrada') }
}
export class ReferenciaNoEncontrada extends Error {
  constructor() { super('Referencia no encontrada') }
}
export class TerritorioInvalido extends Error {
  constructor() { super('La Estaca o el barrio no están activos o no corresponden') }
}
export class CatalogoInvalido extends Error {
  constructor() { super('El área o rol de voluntario no está activo o no corresponde') }
}
export class LimiteRevelacionesAlcanzado extends Error {
  constructor() { super('Límite de revelaciones de documento alcanzado') }
}
