import { GestionarEstacas } from '../src/modules/estacas/application/gestionar-estacas.use-case'
import { CrearEstaca } from '../src/modules/estacas/application/crear-estaca.use-case'
import { ListarEstacas } from '../src/modules/estacas/application/listar-estacas.use-case'
import { EstacaDuplicadaError } from '../src/modules/estacas/domain/estaca'
import { GestionarBarrios } from '../src/modules/barrios/application/gestionar-barrios.use-case'
import { BarrioDuplicado, EstacaNoDisponible } from '../src/modules/barrios/domain/barrio'
import { GestionarCatalogos } from '../src/modules/catalogos/application/gestionar-catalogos.use-case'
import { CatalogoDuplicado } from '../src/modules/catalogos/domain/catalogo'
import { EstacaEnMemoria, BarrioEnMemoria, CatalogoEnMemoria } from './support/in-memory-estructura'

describe('casos de uso de estructura', () => {
  it('edita, comprueba unicidad y oculta Estacas desactivadas', async () => {
    const repo = new EstacaEnMemoria()
    const crear = new CrearEstaca(repo)
    const gestionar = new GestionarEstacas(repo)
    const listar = new ListarEstacas(repo)
    const primera = await crear.ejecutar({ codigo: 'uno', nombre: 'Primera' })
    await crear.ejecutar({ codigo: 'dos', nombre: 'Segunda' })
    await expect(gestionar.editar(primera.id, { codigo: 'DOS' })).rejects.toBeInstanceOf(EstacaDuplicadaError)
    expect((await gestionar.editar(primera.id, { nombre: 'Actualizada' })).nombre).toBe('Actualizada')
    await gestionar.desactivar(primera.id)
    expect(await listar.ejecutar()).toHaveLength(1)
    expect(await listar.ejecutar(true)).toHaveLength(2)
  })

  it('limita la unicidad del barrio a su Estaca y oculta los desactivados', async () => {
    const estacas = new EstacaEnMemoria()
    const primera = await estacas.crear({ codigo: 'UNO', nombre: 'Primera' })
    const segunda = await estacas.crear({ codigo: 'DOS', nombre: 'Segunda' })
    const repo = new BarrioEnMemoria(estacas)
    const gestionar = new GestionarBarrios(repo)
    const barrio = await gestionar.crear({ estacaId: primera.id, nombre: ' Centro ' })
    await expect(gestionar.crear({ estacaId: primera.id, nombre: 'CENTRO' })).rejects.toBeInstanceOf(BarrioDuplicado)
    await gestionar.crear({ estacaId: segunda.id, nombre: 'Centro' })
    await gestionar.desactivar(barrio.id)
    expect(await gestionar.listar(primera.id)).toHaveLength(0)
    expect(await gestionar.listar(primera.id, true)).toHaveLength(1)
    await estacas.desactivar(primera.id)
    await expect(gestionar.crear({ estacaId: primera.id, nombre: 'Otro' })).rejects.toBeInstanceOf(EstacaNoDisponible)
  })

  it('separa tipos y valida duplicados de catálogos', async () => {
    const gestionar = new GestionarCatalogos(new CatalogoEnMemoria())
    const primero = await gestionar.crear({ tipo: 'activity_type', etiqueta: ' General ' })
    await expect(gestionar.crear({ tipo: 'activity_type', etiqueta: 'GENERAL' }))
      .rejects.toBeInstanceOf(CatalogoDuplicado)
    await gestionar.crear({ tipo: 'meeting_type', etiqueta: 'General' })
    expect(await gestionar.listar('activity_type')).toHaveLength(1)
    await gestionar.editar(primero.id, { activo: false })
    expect(await gestionar.listar('activity_type')).toHaveLength(0)
    expect(await gestionar.listar('activity_type', true)).toHaveLength(1)
  })
})
