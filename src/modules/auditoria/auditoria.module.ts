import { Global, Module } from '@nestjs/common'
import { AuditLogService } from './application/audit-log.service'
import { AuditLog, AuditLogRepository } from './application/ports/audit-log'
import { AuditLogDrizzleRepository } from './infrastructure/audit-log.drizzle.repository'
import { AuditoriaController } from './presentation/auditoria.controller'

@Global()
@Module({
  controllers: [AuditoriaController],
  providers: [
    { provide: AuditLog, useClass: AuditLogService },
    { provide: AuditLogRepository, useClass: AuditLogDrizzleRepository }
  ],
  exports: [AuditLog]
})
export class AuditoriaModule {}
