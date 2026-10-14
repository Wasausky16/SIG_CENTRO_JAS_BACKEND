import type { TarjetaCreada } from './trello.client'

export interface TareaParaTrello {
  tarjetaId: string | null
  titulo: string
  descripcion: string | null
  venceEl: string | null
  estado: 'Pendiente' | 'En Progreso' | 'En Revisión' | 'Completada'
  estacaId: string | null
}

// Puerto público del módulo: otros módulos (tareas) sincronizan sin conocer credenciales ni HTTP.
export abstract class TrelloGateway {
  abstract sincronizarTarea(tarea: TareaParaTrello): Promise<TarjetaCreada>
}
