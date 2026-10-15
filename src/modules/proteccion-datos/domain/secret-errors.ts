export class SecretoCifradoInvalidoError extends Error {
  constructor() {
    super('No se pudo descifrar el secreto guardado')
  }
}
