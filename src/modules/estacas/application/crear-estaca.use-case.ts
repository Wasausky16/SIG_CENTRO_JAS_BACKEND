import { Injectable } from '@nestjs/common'
import { type Estaca, EstacaDuplicadaError } from '../domain/estaca'
import { EstacaRepository } from './ports/estaca.repository'

@Injectable()
export class CrearEstaca {
  constructor(private readonly estacas: EstacaRepository) {}

  async ejecutar(datos: { codigo: string; nombre: string }): Promise<Estaca> {
    const nombre = datos.nombre.trim()
    const codigo = datos.codigo.trim().toUpperCase()
    if (await this.estacas.buscarPorNombre(nombre)) throw new EstacaDuplicadaError(nombre)
    if (await this.estacas.buscarPorCodigo(codigo)) throw new EstacaDuplicadaError(codigo)
    return this.estacas.crear({ codigo, nombre })
  }
}
