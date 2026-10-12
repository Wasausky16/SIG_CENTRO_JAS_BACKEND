export class DniInvalidoError extends Error {
  constructor() {
    super('El documento no tiene un formato válido para su tipo (DNI: 8 dígitos; CE: 9 a 12 caracteres; pasaporte: 6 a 12)')
  }
}

export class DocumentoCifradoInvalidoError extends Error {
  constructor() {
    super('No se pudo descifrar el documento')
  }
}
