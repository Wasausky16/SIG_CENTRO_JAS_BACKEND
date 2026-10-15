import { Inject, Injectable } from '@nestjs/common'
import type { ConfigTrello, Conexion, CredencialesTrello } from '../domain/integracion'
import { ConexionRepository } from './ports/conexion.repository'

export const TRELLO_ENTORNO = Symbol('TRELLO_ENTORNO')
export type TrelloEntorno = Partial<CredencialesTrello>

export const CONFIG_VACIA: ConfigTrello = {
  boardId: '', boardName: '', listTodoId: '', listDoingId: '', listDoneId: ''
}

export const leerConfig = (conexion: Conexion | null): ConfigTrello => {
  const c = conexion?.config ?? {}
  const texto = (v: unknown) => (typeof v === 'string' ? v : '')
  return { boardId: texto(c.boardId), boardName: texto(c.boardName), listTodoId: texto(c.listTodoId),
    listDoingId: texto(c.listDoingId), listDoneId: texto(c.listDoneId) }
}

export const leerCredenciales = (conexion: Conexion | null): CredencialesTrello | null => {
  if (!conexion?.secreto) return null
  try {
    const { apiKey, token } = JSON.parse(conexion.secreto) as Partial<CredencialesTrello>
    return apiKey && token ? { apiKey, token } : null
  } catch { return null }
}

// Conexión efectiva: la de la Estaca si existe y, si no, la del Centro.
@Injectable()
export class TrelloConexion {
  constructor(private readonly repo: ConexionRepository,
    @Inject(TRELLO_ENTORNO) private readonly entorno: TrelloEntorno) {}

  async efectiva(estacaId: string | null): Promise<Conexion | null> {
    if (estacaId) {
      const propia = await this.repo.buscar('trello', estacaId)
      if (propia) return propia
    }
    return this.repo.buscar('trello', null)
  }

  entornoDisponible(): boolean { return Boolean(this.entorno.apiKey && this.entorno.token) }

  credencialesEntorno(): CredencialesTrello | null {
    const { apiKey, token } = this.entorno
    return apiKey && token ? { apiKey, token } : null
  }
}
