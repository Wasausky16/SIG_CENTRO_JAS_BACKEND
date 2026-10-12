import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import type { AuthUser } from '../domain/auth.domain'
import { UserRepository } from './ports/auth.ports'

@Injectable()
export class UpdateProfile {
  constructor(private readonly users: UserRepository, private readonly auditLog: AuditLog) {}

  // El usuario solo puede cambiar su nombre visible; el resto de su cuenta no se toca desde aquí.
  async ejecutar(user: AuthUser, displayName: string): Promise<AuthUser> {
    await this.users.updateDisplayName(user.id, displayName)
    await this.auditLog.record({
      actorUserId: user.id, action: 'auth.perfil.editado', entity: 'user', entityId: user.id,
      metadata: { campos: ['displayName'] }
    })
    return { ...user, displayName }
  }
}
