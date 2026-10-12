import { Module } from '@nestjs/common'
import { AuditoriaModule } from '../auditoria/auditoria.module'
import { GestionarFotos } from './application/gestionar-fotos'
import { AlmacenamientoArchivos } from './application/ports/almacenamiento-archivos'
import { FotosPersonaRepository } from './application/ports/fotos-persona.repository'
import { AlmacenamientoLocal } from './infrastructure/almacenamiento-local'
import { FotosPersonaDrizzleRepository } from './infrastructure/fotos-persona.drizzle.repository'
import { FotosController } from './presentation/fotos.controller'

@Module({ imports: [AuditoriaModule], controllers: [FotosController], providers: [
  GestionarFotos,
  { provide: AlmacenamientoArchivos, useClass: AlmacenamientoLocal },
  { provide: FotosPersonaRepository, useClass: FotosPersonaDrizzleRepository }
] })
export class ArchivosModule {}
