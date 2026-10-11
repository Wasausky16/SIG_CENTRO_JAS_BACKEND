// Error de regla de negocio: lo lanza el dominio/aplicación, no el framework.
// El filtro HTTP lo traduce a 409; así el núcleo no depende de NestJS.
export class DomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = new.target.name
  }
}

// El actor no puede acceder a ese recurso (p. ej. datos de otra Estaca). Se traduce a 403.
export class AccessDeniedError extends DomainError {
  constructor(message = 'No tienes acceso a este recurso') {
    super(message)
  }
}
