import { Module } from '@nestjs/common'
import { GestionarTareas } from './application/gestionar-tareas.use-case'
import { TareaRepository, TaskSyncPort } from './application/ports/tarea.repository'
import { NotConfiguredTaskSync } from './infrastructure/not-configured-task-sync'
import { TareaDrizzleRepository } from './infrastructure/tarea.drizzle.repository'
import { TareasController } from './presentation/tareas.controller'

@Module({
  controllers: [TareasController],
  providers: [GestionarTareas,
    { provide: TareaRepository, useClass: TareaDrizzleRepository },
    { provide: TaskSyncPort, useClass: NotConfiguredTaskSync }]
})
export class TareasModule {}
