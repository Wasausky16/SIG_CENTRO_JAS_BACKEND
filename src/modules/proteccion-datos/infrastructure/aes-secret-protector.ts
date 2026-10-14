import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import type { Env } from '../../../config/env'
import { SecretProtector } from '../application/ports/secret-protector'
import { SecretoCifradoInvalidoError } from '../domain/secret-errors'

const NONCE_BYTES = 12
const TAG_BYTES = 16
const PATTERN = /^s1:([0-9a-f]{24}):([0-9a-f]{32}):([0-9a-f]+)$/

export class AesSecretProtector extends SecretProtector {
  private readonly key: Buffer

  constructor(env: Pick<Env, 'APP_ENCRYPTION_KEY'>) {
    super()
    if (env.APP_ENCRYPTION_KEY.length < 32) throw new Error('La configuración de protección de secretos es inválida')
    // Separación de dominio: la clave de secretos no coincide con la de documentos.
    this.key = createHash('sha256').update(`secretos:${env.APP_ENCRYPTION_KEY}`, 'utf8').digest()
  }

  seal(plain: string): string {
    const nonce = randomBytes(NONCE_BYTES)
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce)
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return `s1:${nonce.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`
  }

  open(sealed: string): string {
    const parts = PATTERN.exec(sealed)
    if (!parts) throw new SecretoCifradoInvalidoError()
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(parts[1], 'hex'))
      const tag = Buffer.from(parts[2], 'hex')
      if (tag.length !== TAG_BYTES) throw new SecretoCifradoInvalidoError()
      decipher.setAuthTag(tag)
      return Buffer.concat([decipher.update(Buffer.from(parts[3], 'hex')), decipher.final()]).toString('utf8')
    } catch {
      throw new SecretoCifradoInvalidoError()
    }
  }
}
