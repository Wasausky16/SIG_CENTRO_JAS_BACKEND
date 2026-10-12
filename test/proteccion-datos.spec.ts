import { envSchema } from '../src/config/env'
import { DocumentProtector } from '../src/modules/proteccion-datos/application/ports/document-protector'
import { DniInvalidoError, DocumentoCifradoInvalidoError } from '../src/modules/proteccion-datos/domain/document-errors'
import { AesDocumentProtector } from '../src/modules/proteccion-datos/infrastructure/aes-document-protector'

const config = { APP_ENCRYPTION_KEY: 'K'.repeat(32), DOCUMENT_PEPPER: 'P'.repeat(32) }
const fixedCipher = 'v1:000102030405060708090a0b:e92b27bc2904e947c2f078174e82c0ed:2631a5c8f0d91b6b'
const fixedIndex = '15ccaa860608462a4f96f1ca788f9a4751983ac7a9d786bc1a176d4e7d913ec0'

describe('protección del DNI', () => {
  const protector: DocumentProtector = new AesDocumentProtector(config)

  it('cifra con nonce aleatorio y recupera el DNI exacto', () => {
    const first = protector.encrypt('12345678')
    const second = protector.encrypt('12345678')
    expect(first).toMatch(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]{16}$/)
    expect(first).not.toBe(second)
    expect(protector.decrypt(first)).toBe('12345678')
    expect(protector.decrypt(second)).toBe('12345678')
  })

  it('descifra un vector fijo AES-256-GCM', () => {
    expect(protector.decrypt(fixedCipher)).toBe('12345678')
  })

  it('genera el índice ciego fijo y normaliza a solo dígitos', () => {
    expect(protector.blindIndex('12345678')).toBe(fixedIndex)
    expect(protector.blindIndex('12-345-678')).toBe(fixedIndex)
    expect(protector.blindIndex('12345679')).not.toBe(fixedIndex)
    expect(new AesDocumentProtector({ ...config, DOCUMENT_PEPPER: 'Q'.repeat(32) })
      .blindIndex('12345678')).not.toBe(fixedIndex)
  })

  it('rechaza texto manipulado, versión inválida y otra clave', () => {
    const parts = fixedCipher.split(':')
    for (const index of [1, 2, 3]) {
      const changed = [...parts]
      changed[index] = `${changed[index][0] === '0' ? '1' : '0'}${changed[index].slice(1)}`
      expect(() => protector.decrypt(changed.join(':'))).toThrow(DocumentoCifradoInvalidoError)
    }
    expect(() => protector.decrypt(fixedCipher.replace('v1:', 'v2:')))
      .toThrow(DocumentoCifradoInvalidoError)
    expect(() => protector.decrypt('v1:malformado'))
      .toThrow(DocumentoCifradoInvalidoError)
    const other = new AesDocumentProtector({ ...config, APP_ENCRYPTION_KEY: 'Z'.repeat(32) })
    expect(() => other.decrypt(fixedCipher)).toThrow(DocumentoCifradoInvalidoError)
  })

  it('valida y enmascara sin exponer los primeros dígitos', () => {
    expect(protector.validateDni('12345678')).toBe(true)
    for (const invalid of ['1234567', '123456789', '1234a678', '12-345-678', '']) {
      expect(protector.validateDni(invalid)).toBe(false)
      expect(() => protector.encrypt(invalid)).toThrow(DniInvalidoError)
    }
    for (const invalid of ['12345', 'ABCDEFGH', '12-345-678', '']) {
      expect(() => protector.mask(invalid)).toThrow(DniInvalidoError)
    }
    expect(protector.mask('12345678')).toBe('****5678')
    expect(() => protector.blindIndex('1234567')).toThrow(DniInvalidoError)
  })

  it('soporta carnet de extranjería y pasaporte con índices que no chocan con el DNI', () => {
    expect(protector.validate('CE', '123456789')).toBe(true)
    expect(protector.validate('CE', '12345678')).toBe(false)
    expect(protector.validate('PASAPORTE', 'AB123456')).toBe(true)
    expect(protector.validate('PASAPORTE', 'ABCDEFGH')).toBe(false)
    const cifrado = protector.encrypt('AB123456', 'PASAPORTE')
    expect(protector.decrypt(cifrado, 'PASAPORTE')).toBe('AB123456')
    expect(() => protector.decrypt(cifrado, 'DNI')).toThrow(DocumentoCifradoInvalidoError)
    expect(protector.mask('AB123456')).toBe('****3456')
    // Mismo número en otro tipo → otro índice; minúsculas y separadores se normalizan.
    expect(protector.blindIndex('123456789', 'CE')).not.toBe(protector.blindIndex('123456789', 'PASAPORTE'))
    expect(protector.blindIndex('ab-123456', 'PASAPORTE')).toBe(protector.blindIndex('AB123456', 'PASAPORTE'))
    expect(protector.blindIndex('12345678')).toBe(fixedIndex)
  })

  it('un texto de búsqueda solo se toma por documento si tiene la forma de uno', () => {
    expect(protector.tiposPosibles('12345678')).toEqual(['DNI', 'PASAPORTE'])
    expect(protector.tiposPosibles('AB123456')).toEqual(['PASAPORTE'])
    expect(protector.tiposPosibles('Carlos')).toEqual([])
    expect(protector.tiposPosibles('Juan Pérez')).toEqual([])
  })

  it('exige un pepper de al menos 32 caracteres en la configuración', () => {
    expect(envSchema.safeParse({ ...process.env, DOCUMENT_PEPPER: 'corto' }).success).toBe(false)
    expect(envSchema.safeParse({ ...process.env, DOCUMENT_PEPPER: 'P'.repeat(32) }).success).toBe(true)
  })
})
