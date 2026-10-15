import type { CredencialesTrello, ListaTrello, TableroTrello } from '../../domain/integracion'

export interface DatosTarjeta {
  nombre: string
  descripcion: string | null
  vence: string | null
  listaId: string
}
export interface TarjetaCreada { id: string; url: string | null; listaId: string }

// Cliente HTTP de Trello. Un fallo del proveedor lanza ProveedorExternoError sin copiar su cuerpo.
export abstract class TrelloClient {
  abstract tableros(credenciales: CredencialesTrello): Promise<TableroTrello[]>
  abstract listas(credenciales: CredencialesTrello, boardId: string): Promise<ListaTrello[]>
  abstract guardarTarjeta(credenciales: CredencialesTrello, tarjetaId: string | null,
    datos: DatosTarjeta): Promise<TarjetaCreada>
}
