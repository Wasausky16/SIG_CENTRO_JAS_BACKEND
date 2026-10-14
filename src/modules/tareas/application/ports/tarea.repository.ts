import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { EstadoTarea, Prioridad, Tarea } from '../../domain/tarea'

export interface DatosTarea {
  titulo: string
  descripcion?: string | null
  responsableId?: string | null
  actividadId?: string | null
  estacaId?: string | null
  venceEl?: string | null
  prioridad?: Prioridad
  estado?: EstadoTarea
  horasEstimadas?: string | null
  etiquetas?: string[] | null
}
export interface FiltroTareas {
  estacaId?: string
  estado?: EstadoTarea
  prioridad?: Prioridad
  actividadId?: string
  responsableId?: string
  sincronizada?: boolean
  q?: string
  page: number
  limit: number
}
export abstract class TareaRepository {
  abstract listar(filtro: FiltroTareas, scope: StakeScope): Promise<{ items: Tarea[]; total: number }>
  abstract buscar(id: string, scope: StakeScope): Promise<Tarea | null>
  abstract crear(datos: DatosTarea, actorId: string): Promise<Tarea>
  abstract editar(id: string, datos: Partial<DatosTarea>, scope: StakeScope): Promise<Tarea | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
  abstract personaValida(id: string, estacaId: string | null): Promise<boolean>
  abstract actividadValida(id: string, estacaId: string | null): Promise<boolean>
  abstract estacaValida(id: string): Promise<boolean>
  abstract marcarSincronizada(id: string, card: TarjetaExterna, scope: StakeScope): Promise<Tarea | null>
  abstract marcarFallida(id: string, error: string, scope: StakeScope): Promise<Tarea | null>
}
export interface TarjetaExterna { id: string; url?: string | null; listId?: string | null }
export abstract class TaskSyncPort {
  abstract sync(task: Tarea): Promise<TarjetaExterna>
}
