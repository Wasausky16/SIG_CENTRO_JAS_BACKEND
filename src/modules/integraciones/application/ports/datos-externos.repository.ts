import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { EventoCalendario, FilaActividad, FilaFinanza, FilaVoluntario } from '../../domain/integracion'

// Modelo de lectura para enviar datos fuera del sistema. Siempre limitado al alcance del actor.
export abstract class DatosExternosRepository {
  abstract eventos(scope: StakeScope): Promise<EventoCalendario[]>
  abstract voluntarios(scope: StakeScope): Promise<FilaVoluntario[]>
  abstract actividades(scope: StakeScope): Promise<FilaActividad[]>
  abstract finanzas(scope: StakeScope): Promise<FilaFinanza[]>
}
