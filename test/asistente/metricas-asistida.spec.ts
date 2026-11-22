import { evaluarCaso, type AcuerdoPredicho } from '../../scripts/asistente/metricas'

const predicho = (texto: string, responsable: string | null, plazo: string | null): AcuerdoPredicho => ({ texto, responsable, plazo, requiereRevision: false })

describe('emparejamiento asistido por responsable', () => {
  const esperado = [
    { texto: 'Imprimir', responsable: 'Diego Huanca Soto', plazo: null },
    { texto: 'Ver lo del salón', responsable: 'Rosa Mamani Flores', plazo: '2026-11-21' }
  ]
  const parafraseado = [
    predicho('Encargarse de la impresión', 'Diego Huanca Soto', null),
    predicho('Coordinar lo relacionado con el salón para el sábado', 'Rosa Mamani Flores', '2026-11-21')
  ]

  it('el modo estricto no reconoce una paráfrasis con pocas palabras en común', () => {
    expect(evaluarCaso(esperado, parafraseado)).toMatchObject({ coincidentes: 0, inventados: 2, completos: 0 })
  })

  it('el modo asistido la empareja por responsable y sigue exigiendo responsable y plazo correctos', () => {
    expect(evaluarCaso(esperado, parafraseado, { porResponsable: true })).toMatchObject({ coincidentes: 2, inventados: 0, completos: 2 })
    const plazoMal = [parafraseado[0], predicho('Coordinar lo relacionado con el salón', 'Rosa Mamani Flores', null)]
    expect(evaluarCaso(esperado, plazoMal, { porResponsable: true })).toMatchObject({ coincidentes: 2, plazoCorrecto: 1, completos: 1 })
  })

  it('no adivina cuando el responsable tiene varios acuerdos sin pareja: sigue siendo ambiguo', () => {
    const dos = [{ texto: 'Pintar las paredes', responsable: 'Diego Huanca Soto', plazo: null },
      { texto: 'Armar el escenario', responsable: 'Diego Huanca Soto', plazo: null }]
    const propuestos = [predicho('Colores nuevos', 'Diego Huanca Soto', null), predicho('Tarimas y sonido', 'Diego Huanca Soto', null)]
    expect(evaluarCaso(dos, propuestos, { porResponsable: true })).toMatchObject({ coincidentes: 0, inventados: 2 })
  })

  it('no empareja acuerdos sin responsable ni de personas distintas', () => {
    const sinNombre = [{ texto: 'Renovar el contrato', responsable: null, plazo: null }]
    expect(evaluarCaso(sinNombre, [predicho('Firmar documento del local', null, null)], { porResponsable: true }).coincidentes).toBe(0)
    expect(evaluarCaso(esperado, [predicho('Encargarse de la impresión', 'Rosa Mamani Flores', null)], { porResponsable: true }).completos).toBe(0)
  })

  it('el umbral de texto es configurable', () => {
    const e = [{ texto: 'Enviar informe de asistencia', responsable: null, plazo: null }]
    const p = [predicho('Enviar el reporte', null, null)]
    expect(evaluarCaso(e, p).coincidentes).toBe(0)
    expect(evaluarCaso(e, p, { umbral: 0.2 }).coincidentes).toBe(1)
  })
})
