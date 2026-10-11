import { Injectable } from '@nestjs/common'
import type { StakeScope } from '../../auth/domain/auth.domain'
import type { Estaca } from '../domain/estaca'
import { EstacaRepository } from './ports/estaca.repository'

@Injectable()
export class ListarEstacas {
  constructor(private readonly estacas: EstacaRepository) {}

  ejecutar(incluirInactivas = false, scope: StakeScope = { kind: 'all' }): Promise<Estaca[]> {
    return this.estacas.listar(incluirInactivas, scope)
  }
}
