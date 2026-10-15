import { Injectable } from '@nestjs/common'
import { ProveedorExternoError, type CredencialesTrello, type ListaTrello, type TableroTrello } from '../domain/integracion'
import { type DatosTarjeta, type TarjetaCreada, TrelloClient } from '../application/ports/trello.client'

const API = 'https://api.trello.com/1'
const TIMEOUT_MS = 10_000

interface TarjetaRaw { id?: string; shortUrl?: string; idList?: string }

@Injectable()
export class TrelloHttpClient extends TrelloClient {
  async tableros(c: CredencialesTrello): Promise<TableroTrello[]> {
    const datos = await this.pedir<{ id: string; name: string; url: string }[]>('GET', '/members/me/boards', c, { fields: 'name,url' })
    return datos.map((t) => ({ id: t.id, name: t.name, url: t.url }))
  }

  async listas(c: CredencialesTrello, boardId: string): Promise<ListaTrello[]> {
    const datos = await this.pedir<{ id: string; name: string }[]>('GET', `/boards/${encodeURIComponent(boardId)}/lists`, c)
    return datos.map((l) => ({ id: l.id, name: l.name }))
  }

  async guardarTarjeta(c: CredencialesTrello, tarjetaId: string | null, d: DatosTarjeta): Promise<TarjetaCreada> {
    const cuerpo = { name: d.nombre, desc: d.descripcion ?? '', due: d.vence ?? '', idList: d.listaId }
    const tarjeta = tarjetaId
      ? await this.pedir<TarjetaRaw>('PUT', `/cards/${encodeURIComponent(tarjetaId)}`, c, cuerpo)
      : await this.pedir<TarjetaRaw>('POST', '/cards', c, cuerpo)
    // Solo una tarjeta con id real cuenta como sincronizada.
    if (!tarjeta.id) throw new ProveedorExternoError('Trello')
    return { id: tarjeta.id, url: tarjeta.shortUrl ?? null, listaId: tarjeta.idList ?? d.listaId }
  }

  private async pedir<T>(metodo: 'GET' | 'POST' | 'PUT', ruta: string, c: CredencialesTrello,
    parametros: Record<string, string> = {}): Promise<T> {
    const url = new URL(`${API}${ruta}`)
    const query = new URLSearchParams({ ...parametros, key: c.apiKey, token: c.token })
    try {
      const res = await fetch(`${url.toString()}?${query.toString()}`, { method: metodo, signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!res.ok) throw new ProveedorExternoError('Trello')
      return (await res.json()) as T
    } catch (error) {
      // El cuerpo y la URL del error pueden contener la clave: se descarta y se informa algo genérico.
      if (error instanceof ProveedorExternoError) throw error
      throw new ProveedorExternoError('Trello')
    }
  }
}
