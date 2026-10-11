import { Injectable } from '@nestjs/common'
import { TaskSyncPort } from '../application/ports/tarea.repository'
import type { Tarea } from '../domain/tarea'

@Injectable()
export class NotConfiguredTaskSync extends TaskSyncPort {
  async sync(_task: Tarea): Promise<never> {
    throw new Error('La sincronización con Trello no está configurada')
  }
}
