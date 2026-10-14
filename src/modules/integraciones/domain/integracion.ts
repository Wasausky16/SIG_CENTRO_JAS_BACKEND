import { DomainError } from '../../../common/domain-error'

export const PROVEEDORES = ['trello', 'apps_script', 'google'] as const
export type Proveedor = (typeof PROVEEDORES)[number]

// Conexión de la organización con un proveedor externo. `estacaId` nulo = del Centro.
export interface Conexion {
  id: string
  proveedor: Proveedor
  estacaId: string | null
  // Secreto ya descifrado: nunca sale de la capa de aplicación ni llega a una respuesta HTTP.
  secreto: string | null
  config: Record<string, unknown>
  actualizadoEn: Date
}

export interface CredencialesTrello { apiKey: string; token: string }
export interface ConfigTrello {
  boardId: string
  boardName: string
  listTodoId: string
  listDoingId: string
  listDoneId: string
}
export interface TableroTrello { id: string; name: string; url: string }
export interface ListaTrello { id: string; name: string }

export class IntegracionNoConfigurada extends DomainError {
  constructor(proveedor: string) { super(`La integración con ${proveedor} no está configurada`) }
}
export class ProveedorExternoError extends DomainError {
  constructor(proveedor: string) { super(`El servicio externo de ${proveedor} no respondió correctamente`) }
}
