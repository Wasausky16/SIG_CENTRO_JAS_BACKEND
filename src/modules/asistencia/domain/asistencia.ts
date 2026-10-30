import { DomainError } from '../../../common/domain-error'

export type EstadoAsistencia = 'Presente' | 'Tarde' | 'Ausente' | 'Justificado'

export interface RegistroAsistencia {
  personaId: string
  estado: EstadoAsistencia
  confirmado: boolean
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
  confirmados: number
  porcentaje: string
  porBarrio: DesgloseBarrio[]
  notas: string | null
  generadoEn: Date
}

export class RecursoNoEncontrado extends DomainError {
  constructor() { super('Recurso no encontrado o fuera de alcance') }
}

export type TipoListado = 'confirmados' | 'asistencia'

// Fila del listado de una sesión; mismas columnas que los reportes en PDF del Centro JAS.
export interface FilaListado {
  nombre: string
  celular: string | null
  fechaNacimiento: string | null
  miembro: boolean
  edad: number | null
  estaca: string
  barrio: string | null
}

export interface ListadoSesion {
  actividadId: string
  fecha: string
  tipo: TipoListado
  confirmaron: number
  asistenciaReal: number
  enEsteReporte: number
  filas: FilaListado[]
}

export class PersonaNoParticipante extends DomainError {
  constructor() { super('Solo los participantes registran asistencia: la persona no es participante') }
}

export class PersonaInvalida extends DomainError {
  constructor() { super('Una persona no existe, está inactiva o fuera del alcance de la actividad') }
}
