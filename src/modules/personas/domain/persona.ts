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

export interface PerfilParticipante { esMiembro: boolean; talentos: string[] | null }
export const DIAS_SEMANA = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'] as const
export type DiaSemana = (typeof DIAS_SEMANA)[number]
export interface PerfilVoluntario {
  areaId: string | null
  // Estado marcado a mano. El que se muestra (`EstadoVoluntario`) también considera la inactividad.
  estado: 'Activo' | 'Inactivo'
  habilidades: string[] | null
  diasDisponibles: DiaSemana[] | null
  ingresoEn: string | null
}
export interface VoluntarioConActividad extends PerfilVoluntario {
  ultimaActividadEn: string | null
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
  constructor() { super('El área de voluntario no está activa o no corresponde') }
}
export class LimiteRevelacionesAlcanzado extends Error {
  constructor() { super('Límite de revelaciones de documento alcanzado') }
}
