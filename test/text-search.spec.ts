import { normalizarBusqueda } from '../src/database/text-search'

describe('normalizarBusqueda', () => {
  it('quita acentos y diéresis y pasa a minúsculas, conservando la letra base', () => {
    expect(normalizarBusqueda('Lucía ZÚÑIGA')).toBe('lucia zuniga')
    expect(normalizarBusqueda('Güemes Ñañez')).toBe('guemes nanez')
  })
})
