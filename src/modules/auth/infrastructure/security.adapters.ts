import { Injectable } from '@nestjs/common'
import { compare, hash } from 'bcryptjs'
import { createHmac, randomBytes } from 'node:crypto'
import { Clock, PasswordHasher, SessionTokens } from '../application/ports/auth.ports'

// bcrypt (JS puro): sin binarios nativos, compatible con los hashes del sistema anterior.
@Injectable()
export class BcryptPasswordHasher extends PasswordHasher {
  private dummyHash: Promise<string> | null = null

  constructor(private readonly cost = 12) {
    super()
  }

  hash(plain: string) {
    return hash(plain, this.cost)
  }

  verify(plain: string, hashed: string) {
    return compare(plain, hashed)
  }

  async verifyAgainstDummy(plain: string) {
    this.dummyHash ??= hash(randomBytes(16).toString('hex'), this.cost)
    await compare(plain, await this.dummyHash)
  }
}

// Token de sesión: 256 bits aleatorios. En la BD se guarda HMAC-SHA256(token, SESSION_SECRET):
// quien robe la BD no puede usar los valores almacenados como cookie.
@Injectable()
export class HmacSessionTokens extends SessionTokens {
  constructor(private readonly secret: string) {
    super()
  }

  generate() {
    const token = randomBytes(32).toString('base64url')
    return { token, hash: this.hash(token) }
  }

  hash(token: string) {
    return createHmac('sha256', this.secret).update(token).digest('hex')
  }
}

@Injectable()
export class SystemClock extends Clock {
  now() {
    return new Date()
  }
}
