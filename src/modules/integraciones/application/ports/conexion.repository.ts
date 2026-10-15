import type { Conexion, Proveedor } from '../../domain/integracion'

export interface GuardarConexion {
  proveedor: Proveedor
  estacaId: string | null
  secreto: string | null
  config: Record<string, unknown>
  actorId: string
}

export abstract class ConexionRepository {
  abstract buscar(proveedor: Proveedor, estacaId: string | null): Promise<Conexion | null>
  abstract guardar(datos: GuardarConexion): Promise<Conexion>
  abstract eliminar(proveedor: Proveedor, estacaId: string | null): Promise<boolean>
}
