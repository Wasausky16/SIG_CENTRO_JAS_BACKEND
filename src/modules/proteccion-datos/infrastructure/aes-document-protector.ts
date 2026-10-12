import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto'
import type { Env } from '../../../config/env'
import { DocumentProtector, type TipoDocumento } from '../application/ports/document-protector'
import { DniInvalidoError, DocumentoCifradoInvalidoError } from '../domain/document-errors'

const NONCE_BYTES = 12
const TAG_BYTES = 16
const CIPHER_PATTERN = /^v1:([0-9a-f]{24}):([0-9a-f]{32}):([0-9a-f]{12,48})$/
// CE y pasaporte deben incluir al menos un dígito (así un nombre como «Carlos» nunca se confunde con un documento).
const FORMATOS: Record<TipoDocumento, RegExp> = {
  DNI: /^[0-9]{8}$/,
  CE: /^(?=.*[0-9])[0-9A-Z]{9,12}$/,
  PASAPORTE: /^(?=.*[0-9])[0-9A-Z]{6,12}$/
}
const normalizar = (tipo: TipoDocumento, valor: string) =>
  tipo === 'DNI' ? valor.replace(/\D/g, '') : valor.toUpperCase().replace(/[^0-9A-Z]/g, '')

export class AesDocumentProtector extends DocumentProtector {
  private readonly key: Buffer
  private readonly pepper: string

  constructor(env: Pick<Env, 'APP_ENCRYPTION_KEY' | 'DOCUMENT_PEPPER'>) {
    super()
    if (env.APP_ENCRYPTION_KEY.length < 32 || env.DOCUMENT_PEPPER.length < 32) {
      throw new Error('La configuración de protección de documentos es inválida')
    }
    this.key = createHash('sha256').update(env.APP_ENCRYPTION_KEY, 'utf8').digest()
    this.pepper = env.DOCUMENT_PEPPER
  }

  encrypt(plain: string, tipo: TipoDocumento = 'DNI'): string {
    if (!this.validate(tipo, plain)) throw new DniInvalidoError()
    const nonce = randomBytes(NONCE_BYTES)
    const cipher = createCipheriv('aes-256-gcm', this.key, nonce)
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()])
    return `v1:${nonce.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${encrypted.toString('hex')}`
  }

  decrypt(value: string, tipo: TipoDocumento = 'DNI'): string {
    const parts = CIPHER_PATTERN.exec(value)
    if (!parts) throw new DocumentoCifradoInvalidoError()
    try {
      const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(parts[1], 'hex'))
      const tag = Buffer.from(parts[2], 'hex')
      if (tag.length !== TAG_BYTES) throw new DocumentoCifradoInvalidoError()
      decipher.setAuthTag(tag)
      const plain = Buffer.concat([
        decipher.update(Buffer.from(parts[3], 'hex')),
        decipher.final()
      ]).toString('utf8')
      if (!this.validate(tipo, plain)) throw new DocumentoCifradoInvalidoError()
      return plain
    } catch {
      throw new DocumentoCifradoInvalidoError()
    }
  }

  blindIndex(plain: string, tipo: TipoDocumento = 'DNI'): string {
    const normalized = normalizar(tipo, plain)
    if (!this.validate(tipo, normalized)) throw new DniInvalidoError()
    // El DNI conserva su índice histórico; los demás incluyen el tipo para que no choquen entre sí.
    const material = tipo === 'DNI' ? normalized : `${tipo}:${normalized}`
    return createHmac('sha256', this.pepper).update(material, 'utf8').digest('hex')
  }

  mask(plain: string): string {
    if (!Object.values(FORMATOS).some((formato) => formato.test(plain))) throw new DniInvalidoError()
    return `****${plain.slice(-4)}`
  }

  validate(tipo: TipoDocumento, plain: string): boolean {
    return FORMATOS[tipo].test(plain)
  }

  tiposPosibles(texto: string): TipoDocumento[] {
    return (Object.keys(FORMATOS) as TipoDocumento[]).filter((tipo) => FORMATOS[tipo].test(normalizar(tipo, texto)))
  }

  validateDni(plain: string): boolean {
    return /^[0-9]{8}$/.test(plain)
  }
}
