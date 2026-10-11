import { Injectable } from '@nestjs/common'
import { InvalidCredentialsError, PasswordReusedError, WrongCurrentPasswordError } from '../domain/auth.domain'
import { Clock, PasswordHasher, SessionRepository, UserRepository } from './ports/auth.ports'

export interface ChangePasswordInput {
  userId: string
  sessionId: string
  currentPassword: string
  newPassword: string
}

@Injectable()
export class ChangePassword {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly hasher: PasswordHasher,
    private readonly clock: Clock
  ) {}

  async ejecutar(input: ChangePasswordInput): Promise<void> {
    const user = await this.users.findById(input.userId)
    if (!user) throw new InvalidCredentialsError()

    if (!(await this.hasher.verify(input.currentPassword, user.passwordHash))) {
      throw new WrongCurrentPasswordError()
    }
    if (input.currentPassword === input.newPassword) throw new PasswordReusedError()

    await this.users.updatePassword(user.id, await this.hasher.hash(input.newPassword))
    // Al cambiar la clave se cierran todas las demás sesiones (por si estaba comprometida).
    await this.sessions.revokeAllForUser(user.id, this.clock.now(), input.sessionId)
  }
}
