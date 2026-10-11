// Error de regla de negocio: lo lanza el dominio/aplicación, no el framework.
// El filtro HTTP lo traduce a 409; así el núcleo no depende de NestJS.
export class DomainError extends Error {
  constructor(message: string) {
    super(message)
    this.name = new.target.name
  }
}
