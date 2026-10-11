import { Global, Module } from '@nestjs/common'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { DocumentProtector } from './application/ports/document-protector'
import { AesDocumentProtector } from './infrastructure/aes-document-protector'

// Global: cualquier módulo que maneje documentos de identidad inyecta DocumentProtector sin reimportar nada.
@Global()
@Module({
  providers: [
    {
      provide: DocumentProtector,
      inject: [ENV],
      useFactory: (env: Env): DocumentProtector => new AesDocumentProtector(env)
    }
  ],
  exports: [DocumentProtector]
})
export class ProteccionDatosModule {}
