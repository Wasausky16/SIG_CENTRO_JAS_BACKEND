import { Module } from '@nestjs/common'
import { AuditoriaModule } from '../auditoria/auditoria.module'
import { GestionarDocumentosAsistencia } from './application/gestionar-documentos-asistencia'
import { GestionarFotos } from './application/gestionar-fotos'
import { AlmacenamientoArchivos } from './application/ports/almacenamiento-archivos'
import { DocumentoAsistenciaRepository } from './application/ports/documento-asistencia.repository'
import { FotosPersonaRepository } from './application/ports/fotos-persona.repository'
import { AlmacenamientoLocal } from './infrastructure/almacenamiento-local'
import { DocumentoAsistenciaDrizzleRepository } from './infrastructure/documento-asistencia.drizzle.repository'
import { FotosPersonaDrizzleRepository } from './infrastructure/fotos-persona.drizzle.repository'
import { DocumentosAsistenciaController } from './presentation/documentos-asistencia.controller'
import { FotosController } from './presentation/fotos.controller'

@Module({ imports: [AuditoriaModule], controllers: [FotosController, DocumentosAsistenciaController], providers: [
  GestionarFotos, GestionarDocumentosAsistencia,
  { provide: AlmacenamientoArchivos, useClass: AlmacenamientoLocal },
  { provide: FotosPersonaRepository, useClass: FotosPersonaDrizzleRepository },
  { provide: DocumentoAsistenciaRepository, useClass: DocumentoAsistenciaDrizzleRepository }
] })
export class ArchivosModule {}
