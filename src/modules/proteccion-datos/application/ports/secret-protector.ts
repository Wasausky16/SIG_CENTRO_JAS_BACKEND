// Cifra secretos de integraciones (tokens, claves de API). Aparte de DocumentProtector: otra clave derivada.
export abstract class SecretProtector {
  abstract seal(plain: string): string
  abstract open(sealed: string): string
}
