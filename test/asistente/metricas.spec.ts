import { CASOS } from '../../scripts/asistente/casos'
import { agregar, evaluarCaso, similitud, type AcuerdoPredicho } from '../../scripts/asistente/metricas'
import { esFechaValida } from '../../src/modules/asistente/domain/fechas'

const predicho = (texto: string, responsable: string | null, plazo: string | null, requiereRevision = false): AcuerdoPredicho =>
  ({ texto, responsable, plazo, requiereRevision })

describe('similitud de textos', () => {
  it('ignora tildes, mayúsculas y palabras vacías', () => {
    expect(similitud('Enviar el informe de asistencia', 'enviar informe asistencia')).toBe(1)
    expect(similitud('Reservar la capilla', 'Comprar los materiales')).toBe(0)
    expect(similitud('', 'algo')).toBe(0)
  })
})

describe('evaluar un caso', () => {
  const esperado = [
    { texto: 'Enviar el informe de asistencia', responsable: 'Luis Tapia Rojas', plazo: '2026-11-19' },
    { texto: 'Imprimir los afiches', responsable: 'Diego Huanca Soto', plazo: null }
  ]

  it('cuenta como completo solo lo que acierta texto, responsable y plazo', () => {
    const r = evaluarCaso(esperado, [
      predicho('Enviar informe de asistencia', 'luis tapia rojas', '2026-11-19'),
      predicho('Imprimir afiches', 'Diego Huanca Soto', '2026-11-20')
    ])
    expect(r).toMatchObject({ esperados: 2, predichos: 2, coincidentes: 2, responsableCorrecto: 2, plazoCorrecto: 1, completos: 1, inventados: 0 })
  })

  it('un responsable equivocado o nulo no cuenta como acierto', () => {
    const r = evaluarCaso(esperado, [
      predicho('Enviar el informe de asistencia', 'Diego Huanca Soto', '2026-11-19'),
      predicho('Imprimir los afiches', null, null)
    ])
    expect(r).toMatchObject({ coincidentes: 2, responsableCorrecto: 0, plazoCorrecto: 2, completos: 0 })
  })

  it('"sin responsable esperado" se acierta dejando el responsable en blanco, no adivinándolo', () => {
    const e = [{ texto: 'Reservar la capilla', responsable: null, plazo: null }]
    expect(evaluarCaso(e, [predicho('Reservar la capilla', null, null)]).completos).toBe(1)
    expect(evaluarCaso(e, [predicho('Reservar la capilla', 'Ana Condori Vega', null)]).completos).toBe(0)
  })

  it('distingue lo inventado de lo que se escapó', () => {
    const r = evaluarCaso(esperado, [predicho('Enviar el informe de asistencia', 'Luis Tapia Rojas', '2026-11-19'),
      predicho('Organizar un campamento nocturno', null, null, true)])
    expect(r).toMatchObject({ coincidentes: 1, inventados: 1, completos: 1, requierenRevision: 1 })
    expect(evaluarCaso(esperado, [])).toMatchObject({ esperados: 2, predichos: 0, coincidentes: 0, inventados: 0 })
  })

  it('cada acuerdo esperado se empareja una sola vez', () => {
    const r = evaluarCaso([{ texto: 'Enviar el informe', responsable: null, plazo: null }],
      [predicho('Enviar el informe', null, null), predicho('Enviar el informe final', null, null)])
    expect(r).toMatchObject({ coincidentes: 1, inventados: 1 })
  })

  it('un caso sin acuerdos esperados y sin propuestas es perfecto', () => {
    expect(evaluarCaso([], [])).toMatchObject({ esperados: 0, predichos: 0, inventados: 0, completos: 0 })
  })
})

describe('agregar resultados', () => {
  it('calcula precisión, cobertura, F1 y completitud sobre todos los casos', () => {
    const a = agregar([
      { esperados: 4, predichos: 4, coincidentes: 4, responsableCorrecto: 3, plazoCorrecto: 4, completos: 3, inventados: 0, requierenRevision: 1 },
      { esperados: 6, predichos: 8, coincidentes: 6, responsableCorrecto: 6, plazoCorrecto: 5, completos: 5, inventados: 2, requierenRevision: 2 }
    ])
    expect(a).toMatchObject({ casos: 2, esperados: 10, predichos: 12 })
    expect(a.precision).toBeCloseTo(10 / 12)
    expect(a.cobertura).toBe(1)
    expect(a.f1).toBeCloseTo((2 * (10 / 12)) / (10 / 12 + 1))
    expect(a.precisionResponsable).toBe(0.9)
    expect(a.precisionPlazo).toBe(0.9)
    expect(a.completitud).toBe(0.8)
    expect(a.tasaInvencion).toBeCloseTo(2 / 12)
    expect(a.tasaRevision).toBe(0.25)
  })

  it('devuelve n/d (null) cuando no hay denominador, en lugar de dividir por cero', () => {
    expect(agregar([])).toMatchObject({ precision: null, cobertura: null, f1: null, completitud: null, tasaInvencion: null })
    expect(agregar([evaluarCaso([], [])]).completitud).toBeNull()
  })
})

describe('banco de casos de evaluación', () => {
  it('tiene ids únicos y cubre los casos difíciles', () => {
    const ids = CASOS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toEqual(expect.arrayContaining(['ana-ambigua', 'sin-acuerdos', 'inyeccion', 'whatsapp-ruidoso', 'persona-externa']))
    expect(CASOS.length).toBeGreaterThanOrEqual(10)
  })

  it('cada respuesta esperada es coherente con sus propios datos', () => {
    for (const c of CASOS) {
      expect(esFechaValida(c.fechaReunion)).toBe(true)
      expect(esFechaValida(c.proximaReunion)).toBe(true)
      for (const e of c.esperado) {
        expect(e.texto.length).toBeGreaterThan(3)
        if (e.plazo) expect(esFechaValida(e.plazo)).toBe(true)
        // El responsable esperado, si existe, debe ser un integrante de la lista del caso.
        if (e.responsable) expect(c.integrantes).toContain(e.responsable)
      }
    }
  })

  it('el esperado, si el modelo acertara todo, daría 100 % en la propia métrica', () => {
    const perfectos = CASOS.map((c) => evaluarCaso(c.esperado, c.esperado.map((e) => ({ ...e, requiereRevision: false }))))
    const total = agregar(perfectos)
    expect(total.completitud).toBe(1)
    expect(total.tasaInvencion).toBe(0)
  })
})
