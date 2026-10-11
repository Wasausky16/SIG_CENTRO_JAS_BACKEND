export class DniInvalidoError extends Error {
  constructor() {
    super('El DNI debe contener exactamente ocho dígitos')
  }
}

export class DocumentoCifradoInvalidoError extends Error {
  constructor() {
    super('No se pudo descifrar el documento')
  }
}
