import { Logger } from '@nestjs/common'
import { AuditLogService } from '../src/modules/auditoria/application/audit-log.service'
import type { AuditEvent } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const evento: AuditEvent = {
  actorUserId: '11111111-1111-4111-8111-111111111111',
  action: 'persona.editada', entity: 'persona', entityId: '22222222-2222-4222-8222-222222222222',
  metadata: { campos: ['correo', 'dni'] }
}

describe('puerto de auditoría', () => {
  it('persiste solo nombres de campos y rechaza valores personales en metadata', async () => {
    const repo = new InMemoryAuditRepository()
    const audit = new AuditLogService(repo)
    await audit.recordOrFail(evento)
    expect(repo.items).toHaveLength(1)
    expect(repo.items[0].metadata).toEqual({ campos: ['correo', 'dni'] })
    expect(JSON.stringify(repo.items[0].metadata)).not.toMatch(/@|\d{8}/)
    await expect(audit.recordOrFail({ ...evento,
      metadata: { campos: ['persona@example.test'] } })).rejects.toThrow('Metadata de auditoría no permitida')
    expect(repo.items).toHaveLength(1)
  })

  it('record informa el fallo y continúa; recordOrFail lo propaga', async () => {
    const repo = new InMemoryAuditRepository()
    repo.fallar = true
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined)
    try {
      const audit = new AuditLogService(repo)
      await expect(audit.record(evento)).resolves.toBeUndefined()
      expect(log).toHaveBeenCalledWith(expect.stringContaining('No se pudo registrar auditoría'))
      await expect(audit.recordOrFail(evento)).rejects.toThrow('Fallo sintético')
    } finally {
      log.mockRestore()
    }
  })
})
