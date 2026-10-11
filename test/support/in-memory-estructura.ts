import { canReadStake, type StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { EstacaRepository } from '../../src/modules/estacas/application/ports/estaca.repository'
import type { Estaca } from '../../src/modules/estacas/domain/estaca'
import { BarrioRepository } from '../../src/modules/barrios/application/ports/barrio.repository'
import type { Barrio } from '../../src/modules/barrios/domain/barrio'
import { CatalogoRepository } from '../../src/modules/catalogos/application/ports/catalogo.repository'
import type { Catalogo, TipoCatalogo } from '../../src/modules/catalogos/domain/catalogo'

// Asigna solo los campos definidos (igual que los repositorios reales): un `undefined` no borra el dato.
const definidos = <T extends object>(datos: T): Partial<T> =>
  Object.fromEntries(Object.entries(datos).filter(([, valor]) => valor !== undefined)) as Partial<T>

export class EstacaEnMemoria extends EstacaRepository {
  readonly datos: Estaca[] = []
  async listar(incluirInactivas = false, scope: StakeScope = { kind: 'all' }) {
    return this.datos.filter((e) => (incluirInactivas || e.activa) && canReadStake(scope, e.id))
  }
  async buscarPorId(id: string) { return this.datos.find((e) => e.id === id) ?? null }
  async buscarPorNombre(nombre: string) {
    return this.datos.find((e) => e.nombre.toLowerCase() === nombre.toLowerCase()) ?? null
  }
  async buscarPorCodigo(codigo: string) {
    return this.datos.find((e) => e.codigo.toLowerCase() === codigo.toLowerCase()) ?? null
  }
  async crear(datos: { codigo: string; nombre: string }) {
    const estaca = { id: crypto.randomUUID(), ...datos, activa: true, creadaEn: new Date() }
    this.datos.push(estaca)
    return estaca
  }
  async editar(id: string, datos: { codigo?: string; nombre?: string }) {
    const estaca = await this.buscarPorId(id)
    if (estaca) Object.assign(estaca, definidos(datos))
    return estaca
  }
  async desactivar(id: string) {
    const estaca = await this.buscarPorId(id)
    if (estaca) estaca.activa = false
    return estaca
  }
}

export class BarrioEnMemoria extends BarrioRepository {
  readonly datos: Barrio[] = []
  constructor(private readonly estacas: EstacaEnMemoria) { super() }
  async listar(estacaId?: string, incluirInactivos = false, scope: StakeScope = { kind: 'all' }) {
    return this.datos.filter((b) => (!estacaId || b.estacaId === estacaId) && canReadStake(scope, b.estacaId) &&
      (incluirInactivos || (b.activo && this.estacas.datos.find((e) => e.id === b.estacaId)?.activa)))
  }
  async buscarPorId(id: string) { return this.datos.find((b) => b.id === id) ?? null }
  async buscarPorNombre(estacaId: string, nombre: string) {
    return this.datos.find((b) => b.estacaId === estacaId && b.nombre.toLowerCase() === nombre.toLowerCase()) ?? null
  }
  async estacaActiva(id: string) { return Boolean(this.estacas.datos.find((e) => e.id === id)?.activa) }
  async crear(datos: { estacaId: string; nombre: string }) {
    const barrio = { id: crypto.randomUUID(), ...datos, activo: true, creadoEn: new Date() }
    this.datos.push(barrio)
    return barrio
  }
  async editar(id: string, datos: { estacaId?: string; nombre?: string }) {
    const barrio = await this.buscarPorId(id)
    if (barrio) Object.assign(barrio, definidos(datos))
    return barrio
  }
  async desactivar(id: string) {
    const barrio = await this.buscarPorId(id)
    if (barrio) barrio.activo = false
    return barrio
  }
}

export class CatalogoEnMemoria extends CatalogoRepository {
  readonly datos: Catalogo[] = []
  async listar(tipo?: TipoCatalogo, incluirInactivos = false) {
    return this.datos.filter((c) => (!tipo || c.tipo === tipo) && (incluirInactivos || c.activo))
  }
  async buscarPorId(id: string) { return this.datos.find((c) => c.id === id) ?? null }
  async buscarPorEtiqueta(tipo: TipoCatalogo, etiqueta: string) {
    return this.datos.find((c) => c.tipo === tipo && c.etiqueta.toLowerCase() === etiqueta.toLowerCase()) ?? null
  }
  async crear(datos: { tipo: TipoCatalogo; etiqueta: string; orden?: number }) {
    const catalogo = { id: crypto.randomUUID(), tipo: datos.tipo, etiqueta: datos.etiqueta,
      orden: datos.orden ?? 0, activo: true }
    this.datos.push(catalogo)
    return catalogo
  }
  async editar(id: string, datos: { tipo?: TipoCatalogo; etiqueta?: string; orden?: number; activo?: boolean }) {
    const catalogo = await this.buscarPorId(id)
    if (catalogo) Object.assign(catalogo, definidos(datos))
    return catalogo
  }
}
