import { Injectable } from '@nestjs/common'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { BarrioDuplicado, BarrioNoEncontrado, EstacaNoDisponible } from '../domain/barrio'
import { BarrioRepository } from './ports/barrio.repository'

@Injectable()
export class GestionarBarrios {
  constructor(private readonly barrios: BarrioRepository) {}

  listar(estacaId?: string, incluirInactivos = false, scope: StakeScope = { kind: 'all' }) {
    return this.barrios.listar(estacaId, incluirInactivos, scope)
  }

  async crear(datos: { estacaId: string; nombre: string }) {
    const nombre = datos.nombre.trim()
    if (!await this.barrios.estacaActiva(datos.estacaId)) throw new EstacaNoDisponible()
    if (await this.barrios.buscarPorNombre(datos.estacaId, nombre)) throw new BarrioDuplicado()
    return this.barrios.crear({ estacaId: datos.estacaId, nombre })
  }

  async editar(id: string, datos: { estacaId?: string; nombre?: string }) {
    const actual = await this.barrios.buscarPorId(id)
    if (!actual) throw new BarrioNoEncontrado()
    const estacaId = datos.estacaId ?? actual.estacaId
    const nombre = datos.nombre?.trim() ?? actual.nombre
    if (!await this.barrios.estacaActiva(estacaId)) throw new EstacaNoDisponible()
    const otro = await this.barrios.buscarPorNombre(estacaId, nombre)
    if (otro && otro.id !== id) throw new BarrioDuplicado()
    return (await this.barrios.editar(id, { estacaId, nombre }))!
  }

  async desactivar(id: string) {
    const barrio = await this.barrios.desactivar(id)
    if (!barrio) throw new BarrioNoEncontrado()
    return barrio
  }
}
