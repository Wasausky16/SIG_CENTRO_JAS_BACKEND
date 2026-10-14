import { Injectable } from '@nestjs/common'
import { IntegracionNoConfigurada } from '../domain/integracion'
import { TrelloClient, type TarjetaCreada } from './ports/trello.client'
import { type TareaParaTrello, TrelloGateway } from './ports/trello.gateway'
import { leerConfig, leerCredenciales, TrelloConexion } from './trello-conexion'

const COLUMNA = { Pendiente: 'listTodoId', 'En Progreso': 'listDoingId',
  'En Revisión': 'listDoingId', Completada: 'listDoneId' } as const

@Injectable()
export class SincronizarTarjeta extends TrelloGateway {
  constructor(private readonly conexion: TrelloConexion, private readonly cliente: TrelloClient) { super() }

  async sincronizarTarea(tarea: TareaParaTrello): Promise<TarjetaCreada> {
    const efectiva = await this.conexion.efectiva(tarea.estacaId)
    const credenciales = leerCredenciales(efectiva) ?? this.conexion.credencialesEntorno()
    const config = leerConfig(efectiva)
    const listaId = config[COLUMNA[tarea.estado]]
    if (!credenciales || !listaId) throw new IntegracionNoConfigurada('Trello')
    return this.cliente.guardarTarjeta(credenciales, tarea.tarjetaId,
      { nombre: tarea.titulo, descripcion: tarea.descripcion, vence: tarea.venceEl, listaId })
  }
}
