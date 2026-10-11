import { Injectable } from '@nestjs/common'
import { canReadStake, type StakeScope } from '../../auth/domain/auth.domain'
import { EstacaDuplicadaError, EstacaNoEncontrada } from '../domain/estaca'
import { EstacaRepository } from './ports/estaca.repository'

@Injectable()
export class GestionarEstacas {
  constructor(private readonly estacas: EstacaRepository) {}

  // Con `scope`, una Estaca ajena responde igual que una inexistente (no revela que existe).
  async obtener(id: string, scope?: StakeScope) {
    const estaca = await this.estacas.buscarPorId(id)
    if (!estaca || (scope && !canReadStake(scope, estaca.id))) throw new EstacaNoEncontrada()
    return estaca
  }

  async editar(id: string, datos: { codigo?: string; nombre?: string }) {
    await this.obtener(id)
    const codigo = datos.codigo?.trim().toUpperCase()
    const nombre = datos.nombre?.trim()
    if (codigo) {
      const otra = await this.estacas.buscarPorCodigo(codigo)
      if (otra && otra.id !== id) throw new EstacaDuplicadaError(codigo)
    }
    if (nombre) {
      const otra = await this.estacas.buscarPorNombre(nombre)
      if (otra && otra.id !== id) throw new EstacaDuplicadaError(nombre)
    }
    return (await this.estacas.editar(id, { codigo, nombre }))!
  }

  async desactivar(id: string) {
    const estaca = await this.estacas.desactivar(id)
    if (!estaca) throw new EstacaNoEncontrada()
    return estaca
  }
}
