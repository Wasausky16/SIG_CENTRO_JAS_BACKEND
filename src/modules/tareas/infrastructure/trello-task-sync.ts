import { Injectable } from '@nestjs/common'
import { IntegracionNoConfigurada } from '../../integraciones/domain/integracion'
import { TrelloGateway } from '../../integraciones/application/ports/trello.gateway'
import { TaskSyncPort } from '../application/ports/tarea.repository'
import { type Tarea, SincronizacionNoConfigurada } from '../domain/tarea'

// Traduce una tarea al puerto público de integraciones; aquí no hay credenciales ni HTTP.
@Injectable()
export class TrelloTaskSync extends TaskSyncPort {
  constructor(private readonly trello: TrelloGateway) { super() }

  async sync(tarea: Tarea) {
    try {
      const tarjeta = await this.trello.sincronizarTarea({ tarjetaId: tarea.trelloCardId, titulo: tarea.titulo,
        descripcion: tarea.descripcion, venceEl: tarea.venceEl, estado: tarea.estado, estacaId: tarea.estacaId })
      return { id: tarjeta.id, url: tarjeta.url, listId: tarjeta.listaId }
    } catch (error) {
      if (error instanceof IntegracionNoConfigurada) throw new SincronizacionNoConfigurada()
      throw error
    }
  }
}
