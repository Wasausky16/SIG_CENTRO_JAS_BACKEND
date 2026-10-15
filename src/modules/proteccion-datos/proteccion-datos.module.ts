import { Global, Module } from '@nestjs/common'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { DocumentProtector } from './application/ports/document-protector'
import { SecretProtector } from './application/ports/secret-protector'
import { AesDocumentProtector } from './infrastructure/aes-document-protector'
import { AesSecretProtector } from './infrastructure/aes-secret-protector'

// Global: cualquier módulo que maneje documentos o secretos inyecta el protector sin reimportar nada.
@Global()
@Module({
  providers: [
    {
      provide: DocumentProtector,
      inject: [ENV],
      useFactory: (env: Env): DocumentProtector => new AesDocumentProtector(env)
    },
    {
      provide: SecretProtector,
      inject: [ENV],
      useFactory: (env: Env): SecretProtector => new AesSecretProtector(env)
    }
  ],
  exports: [DocumentProtector, SecretProtector]
})
export class ProteccionDatosModule {}
