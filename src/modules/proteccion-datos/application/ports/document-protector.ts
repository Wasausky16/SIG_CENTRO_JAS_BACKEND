export abstract class DocumentProtector {
  abstract encrypt(plain: string): string
  abstract decrypt(cipher: string): string
  abstract blindIndex(plain: string): string
  abstract mask(plain: string): string
  abstract validateDni(plain: string): boolean
}
