import { Module } from '@nestjs/common'
import { IntegracionesModule } from '../integraciones/integraciones.module'
import { GestionarTareas } from './application/gestionar-tareas.use-case'
import { TareaRepository, TaskSyncPort } from './application/ports/tarea.repository'
import { TrelloTaskSync } from './infrastructure/trello-task-sync'
import { TareaDrizzleRepository } from './infrastructure/tarea.drizzle.repository'
import { TareasController } from './presentation/tareas.controller'

@Module({
  imports: [IntegracionesModule],
  controllers: [TareasController],
  providers: [GestionarTareas,
    { provide: TareaRepository, useClass: TareaDrizzleRepository },
    { provide: TaskSyncPort, useClass: TrelloTaskSync }]
})
export class TareasModule {}
