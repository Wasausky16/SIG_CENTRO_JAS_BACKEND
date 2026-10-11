import { Injectable } from '@nestjs/common'
import type { Estaca } from '../domain/estaca'
import { EstacaRepository } from './ports/estaca.repository'

@Injectable()
export class ListarEstacas {
  constructor(private readonly estacas: EstacaRepository) {}

  ejecutar(): Promise<Estaca[]> {
    return this.estacas.listar()
  }
}
