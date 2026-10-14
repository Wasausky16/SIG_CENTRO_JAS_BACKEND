import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { type ConfigTrello, type CredencialesTrello, IntegracionNoConfigurada } from '../domain/integracion'
import { ConexionRepository } from './ports/conexion.repository'
import { TrelloClient } from './ports/trello.client'
import { leerConfig, leerCredenciales, TrelloConexion } from './trello-conexion'

export interface GuardarTrello extends Partial<CredencialesTrello>, Partial<ConfigTrello> {}

@Injectable()
export class GestionarTrello {
  constructor(private readonly repo: ConexionRepository, private readonly conexion: TrelloConexion,
    private readonly cliente: TrelloClient, private readonly audit: AuditLog) {}

  // Estado visible: nunca incluye apiKey ni token.
  async estado(estacaId: string | null) {
    const propia = await this.repo.buscar('trello', estacaId)
    return { ...leerConfig(propia), conectado: Boolean(leerCredenciales(propia)),
      entornoDisponible: this.conexion.entornoDisponible() }
  }

  async probar(estacaId: string | null, entrada: Partial<CredencialesTrello>) {
    const credenciales = await this.credenciales(estacaId, entrada)
    return { tableros: await this.cliente.tableros(credenciales) }
  }

  async listas(estacaId: string | null, boardId: string) {
    const credenciales = await this.credenciales(estacaId, {})
    return { listas: await this.cliente.listas(credenciales, boardId) }
  }

  async guardar(estacaId: string | null, entrada: GuardarTrello, actorId: string) {
    const actual = await this.repo.buscar('trello', estacaId)
    const credenciales = await this.credenciales(estacaId, entrada)
    const config = { ...leerConfig(actual), ...Object.fromEntries(
      (['boardId', 'boardName', 'listTodoId', 'listDoingId', 'listDoneId'] as const)
        .filter((k) => entrada[k] !== undefined).map((k) => [k, entrada[k]])) }
    await this.repo.guardar({ proveedor: 'trello', estacaId, secreto: JSON.stringify(credenciales),
      config, actorId })
    await this.audit.record({ actorUserId: actorId, action: 'integracion.trello_configurada',
      entity: 'integracion', entityId: estacaId })
    return this.estado(estacaId)
  }

  async desconectar(estacaId: string | null, actorId: string) {
    await this.repo.eliminar('trello', estacaId)
    await this.audit.record({ actorUserId: actorId, action: 'integracion.trello_desconectada',
      entity: 'integracion', entityId: estacaId })
  }

  // Prioridad: lo enviado > lo guardado > variables del servidor.
  private async credenciales(estacaId: string | null, entrada: Partial<CredencialesTrello>) {
    if (entrada.apiKey && entrada.token) return { apiKey: entrada.apiKey, token: entrada.token }
    const guardadas = leerCredenciales(await this.repo.buscar('trello', estacaId))
    const resultado = guardadas ?? this.conexion.credencialesEntorno()
    if (!resultado) throw new IntegracionNoConfigurada('Trello')
    return resultado
  }
}
