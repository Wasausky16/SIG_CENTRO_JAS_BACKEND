import { DomainError } from '../../../common/domain-error'

export type Prioridad = 'Baja' | 'Media' | 'Alta' | 'Urgente'
export type EstadoTarea = 'Pendiente' | 'En Progreso' | 'En Revisión' | 'Completada'
export type EstadoSync = 'no_sincronizada' | 'sincronizada' | 'fallida'

export interface Tarea {
  id: string
  titulo: string
  descripcion: string | null
  responsableId: string | null
  actividadId: string | null
  estacaId: string | null
  venceEl: string | null
  prioridad: Prioridad
  estado: EstadoTarea
  horasEstimadas: string | null
  etiquetas: string[] | null
  syncStatus: EstadoSync
  syncError: string | null
  trelloCardId: string | null
  trelloCardUrl: string | null
  trelloListId: string | null
  trelloSyncedAt: Date | null
  creadoEn: Date
  actualizadoEn: Date
}

export class TareaNoEncontrada extends DomainError {
  constructor() { super('Tarea no encontrada') }
}
export class ReferenciaTareaInvalida extends DomainError {
  constructor() { super('Referencia de tarea inválida o fuera de alcance') }
}
export class SincronizacionNoConfigurada extends DomainError {
  constructor() { super('La sincronización con Trello no está configurada') }
}
