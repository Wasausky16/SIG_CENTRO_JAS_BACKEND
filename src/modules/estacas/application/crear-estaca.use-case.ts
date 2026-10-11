import { Injectable } from '@nestjs/common'
import { type Estaca, EstacaDuplicadaError } from '../domain/estaca'
import { EstacaRepository } from './ports/estaca.repository'

@Injectable()
export class CrearEstaca {
  constructor(private readonly estacas: EstacaRepository) {}

  async ejecutar(nombre: string): Promise<Estaca> {
    const limpio = nombre.trim()
    if (await this.estacas.buscarPorNombre(limpio)) {
      throw new EstacaDuplicadaError(limpio)
    }
    return this.estacas.crear(limpio)
  }
}
