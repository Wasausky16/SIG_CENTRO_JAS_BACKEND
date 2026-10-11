import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Actividad, Asignacion, ElementoChecklist, EstadoActividad } from '../../domain/actividad'

export interface DatosActividad {
  titulo: string
  descripcion?: string | null
  tipoId?: string | null
  estacaId?: string | null
  inicio?: string | null
  fin?: string | null
  lugar?: string | null
  coordinadorUsuarioId?: string | null
  presupuestoEstimado?: string | null
  beneficiariosObjetivo?: number | null
  objetivos?: string[] | null
}
export interface FiltroActividades {
  estacaId?: string
  estado?: EstadoActividad
  desde?: string
  hasta?: string
  page: number
  limit: number
}

export abstract class ActividadRepository {
  abstract listar(filtro: FiltroActividades, scope: StakeScope): Promise<{ items: Actividad[]; total: number }>
  abstract buscar(id: string, scope: StakeScope): Promise<Actividad | null>
  abstract crear(datos: DatosActividad, actorId: string): Promise<Actividad>
  abstract editar(id: string, datos: Partial<DatosActividad>, scope: StakeScope): Promise<Actividad | null>
  abstract cambiarEstado(id: string, actual: EstadoActividad, siguiente: EstadoActividad,
    scope: StakeScope): Promise<Actividad | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
  abstract asignaciones(id: string): Promise<Asignacion[]>
  abstract reemplazarAsignaciones(id: string, datos: Asignacion[], scope: StakeScope): Promise<boolean>
  abstract checklist(id: string): Promise<ElementoChecklist[]>
  abstract reemplazarChecklist(id: string, datos: Omit<ElementoChecklist, 'id'>[],
    scope: StakeScope): Promise<boolean>
  abstract tipoValido(id: string): Promise<boolean>
  abstract estacaValida(id: string): Promise<boolean>
}

export abstract class PersonasVisibles {
  abstract existen(ids: string[], scope: StakeScope): Promise<boolean>
}
