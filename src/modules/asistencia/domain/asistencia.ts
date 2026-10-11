import { DomainError } from '../../../common/domain-error'

export type EstadoAsistencia = 'Presente' | 'Tarde' | 'Ausente' | 'Justificado'

export interface RegistroAsistencia {
  personaId: string
  estado: EstadoAsistencia
  notas: string | null
}

export interface AsistenciaGuardada extends RegistroAsistencia {
  barrioId: string | null
}

export interface DesgloseBarrio {
  barrioId: string | null
  esperados: number
  presentes: number
  porcentaje: string
}

export interface ReporteAsistencia {
  id: string
  actividadId: string
  fecha: string
  esperados: number
  presentes: number
  porcentaje: string
  porBarrio: DesgloseBarrio[]
  notas: string | null
  generadoEn: Date
}

export class RecursoNoEncontrado extends DomainError {
  constructor() { super('Recurso no encontrado o fuera de alcance') }
}

export class PersonaInvalida extends DomainError {
  constructor() { super('Una persona no existe, está inactiva o fuera del alcance de la actividad') }
}
