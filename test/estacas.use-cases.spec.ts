import { CrearEstaca } from '../src/modules/estacas/application/crear-estaca.use-case'
import { ListarEstacas } from '../src/modules/estacas/application/listar-estacas.use-case'
import { EstacaRepository } from '../src/modules/estacas/application/ports/estaca.repository'
import { type Estaca, EstacaDuplicadaError } from '../src/modules/estacas/domain/estaca'

// Adaptador en memoria: los casos de uso se prueban sin BD ni framework.
class EstacaEnMemoria extends EstacaRepository {
  private readonly datos: Estaca[] = []

  async listar(incluirInactivas = false) {
    return this.datos.filter((e) => incluirInactivas || e.activa)
      .sort((a, b) => a.nombre.localeCompare(b.nombre))
  }

  async buscarPorId(id: string) {
    return this.datos.find((e) => e.id === id) ?? null
  }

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
    if (estaca) Object.assign(estaca, datos)
    return estaca
  }

  async desactivar(id: string) {
    const estaca = await this.buscarPorId(id)
    if (estaca) estaca.activa = false
    return estaca
  }
}

describe('casos de uso de estacas', () => {
  it('lista vacío al inicio y devuelve lo creado', async () => {
    const repo = new EstacaEnMemoria()
    expect(await new ListarEstacas(repo).ejecutar()).toEqual([])
    const creada = await new CrearEstaca(repo).ejecutar({ codigo: ' pau ', nombre: '  Paucarpata ' })
    expect(creada.nombre).toBe('Paucarpata')
    expect(creada.codigo).toBe('PAU')
    expect(await new ListarEstacas(repo).ejecutar()).toHaveLength(1)
  })

  it('rechaza nombres duplicados sin distinguir mayúsculas', async () => {
    const repo = new EstacaEnMemoria()
    const crear = new CrearEstaca(repo)
    await crear.ejecutar({ codigo: 'PAU', nombre: 'Paucarpata' })
    await expect(crear.ejecutar({ codigo: 'XXX', nombre: 'PAUCARPATA' })).rejects.toBeInstanceOf(EstacaDuplicadaError)
    await expect(crear.ejecutar({ codigo: 'pau', nombre: 'Otra' })).rejects.toBeInstanceOf(EstacaDuplicadaError)
  })
})
