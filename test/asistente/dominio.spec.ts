import type { Integrante, SalidaExtraccion } from '../../src/modules/asistente/domain/asistente'
import { estimarCostoUsd } from '../../src/modules/asistente/domain/costo'
import { construirBorrador } from '../../src/modules/asistente/domain/construir-borrador'
import { emparejarResponsable, tokensDeNombre } from '../../src/modules/asistente/domain/emparejar-responsable'
import { diasEntre, esFechaValida, fechaEnLima, sumarDias } from '../../src/modules/asistente/domain/fechas'
import { clasificar, construirSeguimiento, type AcuerdoSeguimiento } from '../../src/modules/asistente/domain/seguimiento'

// Datos sintéticos: ningún nombre corresponde a personas reales del Centro.
const ANA: Integrante = { id: 'p-ana', nombre: 'Ana Condori Vega' }
const LUIS: Integrante = { id: 'p-luis', nombre: 'Luis Tapia Rojas' }
const ANA2: Integrante = { id: 'p-ana2', nombre: 'Ana Paredes' }
const MARIA: Integrante = { id: 'p-maria', nombre: 'María José Quispe' }

describe('emparejar responsables', () => {
  it('normaliza tildes, mayúsculas, signos y tratamientos', () => {
    expect(tokensDeNombre('Hermana MARÍA-José, de la Quispe')).toEqual(['maria', 'jose', 'quispe'])
  })

  it('encuentra el nombre completo aunque cambien tildes o el orden de mayúsculas', () => {
    expect(emparejarResponsable('maria jose quispe', [ANA, LUIS, MARIA]).integrante).toEqual(MARIA)
  })

  it('acepta solo el nombre de pila cuando es único', () => {
    expect(emparejarResponsable('Luis', [ANA, LUIS, MARIA]).integrante).toEqual(LUIS)
    expect(emparejarResponsable('hermana Luis', [ANA, LUIS]).integrante).toEqual(LUIS)
  })

  it('con dos personas igual de probables no adivina y entrega candidatos', () => {
    const r = emparejarResponsable('Ana', [ANA, ANA2, LUIS])
    expect(r.integrante).toBeNull()
    expect(r.candidatos).toEqual([ANA, ANA2])
  })

  it('el nombre completo desempata frente al nombre de pila repetido', () => {
    expect(emparejarResponsable('Ana Paredes', [ANA, ANA2]).integrante).toEqual(ANA2)
  })

  it('acepta una mención más larga que contiene el nombre completo', () => {
    expect(emparejarResponsable('Hna. Ana Condori Vega de Tapia', [ANA, LUIS]).integrante).toEqual(ANA)
  })

  it('no inventa coincidencias con personas ausentes, vacías o solo cargos', () => {
    expect(emparejarResponsable('Pedro', [ANA, LUIS])).toEqual({ integrante: null, candidatos: [] })
    expect(emparejarResponsable(null, [ANA])).toEqual({ integrante: null, candidatos: [] })
    expect(emparejarResponsable('   ', [ANA])).toEqual({ integrante: null, candidatos: [] })
    expect(emparejarResponsable('la presidenta', [ANA])).toEqual({ integrante: null, candidatos: [] })
  })
})

describe('fechas', () => {
  it('valida fechas reales y rechaza las que se corren de mes', () => {
    expect(esFechaValida('2026-11-21')).toBe(true)
    expect(esFechaValida('2026-02-31')).toBe(false)
    expect(esFechaValida('21/11/2026')).toBe(false)
    expect(esFechaValida('2026-13-01')).toBe(false)
  })

  it('suma y resta días entre fechas civiles', () => {
    expect(sumarDias('2026-11-28', 7)).toBe('2026-12-05')
    expect(diasEntre('2026-11-21', '2026-11-24')).toBe(3)
    expect(diasEntre('2026-11-21', '2026-11-20')).toBe(-1)
    expect(diasEntre('2026-12-31', '2027-01-01')).toBe(1)
  })

  it('"hoy" se mide en hora de Lima, no en UTC', () => {
    // 22:00 del 21 en Lima ya es el 22 en UTC.
    expect(fechaEnLima(new Date('2026-11-22T03:00:00Z'))).toBe('2026-11-21')
    expect(fechaEnLima(new Date('2026-11-22T05:30:00Z'))).toBe('2026-11-22')
  })
})

const salida = (acuerdos: SalidaExtraccion['acuerdos'], resumen = ' Se habló de la actividad. '): SalidaExtraccion => ({
  resumen, acuerdos,
  uso: { modelo: 'claude-opus-5-5', tokensEntrada: 1000, tokensSalida: 500, tokensCacheLectura: 0, tokensCacheEscritura: 0 }
})

describe('construir el borrador de acuerdos', () => {
  const reunion = '2026-11-15'

  it('resuelve responsable y plazo cuando todo es claro', () => {
    const b = construirBorrador(salida([{ texto: ' Enviar el informe ', responsable: 'Luis', plazo: '2026-11-20' }]),
      [ANA, LUIS], reunion)
    expect(b.resumen).toBe('Se habló de la actividad.')
    expect(b.acuerdos).toEqual([{ texto: 'Enviar el informe', responsableId: 'p-luis', responsableMencionado: 'Luis',
      candidatos: [], plazo: '2026-11-20', requiereRevision: false, motivosRevision: [] }])
    expect(b.advertencias).toEqual([])
  })

  it('marca para revisión lo que no se pudo resolver, sin inventar datos', () => {
    const b = construirBorrador(salida([
      { texto: 'Reservar la capilla', responsable: 'Ana', plazo: null },
      { texto: 'Comprar insumos', responsable: 'Pedro', plazo: null },
      { texto: 'Armar la agenda', responsable: null, plazo: null }
    ]), [ANA, ANA2], reunion)
    expect(b.acuerdos.map((a) => a.responsableId)).toEqual([null, null, null])
    expect(b.acuerdos.every((a) => a.requiereRevision)).toBe(true)
    expect(b.acuerdos[0].candidatos).toEqual([ANA, ANA2])
    expect(b.acuerdos[0].motivosRevision[0]).toMatch(/más de una persona/)
    expect(b.acuerdos[1].motivosRevision[0]).toMatch(/No encontré/)
    expect(b.acuerdos[2].motivosRevision[0]).toMatch(/No se indicó/)
  })

  it('descarta plazos imposibles, anteriores a la reunión o a más de un año', () => {
    const b = construirBorrador(salida([
      { texto: 'A', responsable: 'Luis', plazo: '2026-02-31' },
      { texto: 'B', responsable: 'Luis', plazo: '2026-11-01' },
      { texto: 'C', responsable: 'Luis', plazo: '2028-01-01' },
      { texto: 'D', responsable: 'Luis', plazo: '2026-11-15' }
    ]), [LUIS], reunion)
    expect(b.acuerdos.map((a) => a.plazo)).toEqual([null, null, null, '2026-11-15'])
    expect(b.acuerdos.map((a) => a.requiereRevision)).toEqual([true, true, true, false])
  })

  it('un acuerdo sin plazo es válido: no exige revisión por eso', () => {
    const b = construirBorrador(salida([{ texto: 'Llamar al obispo', responsable: 'Luis', plazo: null }]), [LUIS], reunion)
    expect(b.acuerdos[0]).toMatchObject({ plazo: null, requiereRevision: false })
  })

  it('quita vacíos y repetidos aunque cambien tildes o mayúsculas', () => {
    const b = construirBorrador(salida([
      { texto: 'Preparar la lección', responsable: 'Luis', plazo: null },
      { texto: '  ', responsable: 'Luis', plazo: null },
      { texto: 'PREPARAR LA LECCIÓN.', responsable: 'Luis', plazo: null }
    ]), [LUIS], reunion)
    expect(b.acuerdos).toHaveLength(1)
  })

  it('limita a 30 acuerdos y avisa de los omitidos', () => {
    const muchos = Array.from({ length: 33 }, (_, i) => ({ texto: `Tarea número ${i}`, responsable: 'Luis', plazo: null }))
    const b = construirBorrador(salida(muchos), [LUIS], reunion)
    expect(b.acuerdos).toHaveLength(30)
    expect(b.advertencias).toEqual(['Se omitieron 3 acuerdos por exceder el máximo de 30 por minuta'])
  })

  it('avisa cuando no hay acuerdos y recorta textos excesivos', () => {
    expect(construirBorrador(salida([]), [LUIS], reunion).advertencias).toEqual(['No se detectaron acuerdos en las notas'])
    const largo = construirBorrador(salida([{ texto: 'x'.repeat(6000), responsable: 'Luis', plazo: null }]), [LUIS], reunion)
    expect(largo.acuerdos[0].texto).toHaveLength(5000)
  })
})

const acuerdo = (extra: Partial<AcuerdoSeguimiento> = {}): AcuerdoSeguimiento => ({
  acuerdoId: 'a1', reunionId: 'r1', reunionTitulo: 'Consejo semanal', reunionFecha: new Date('2026-11-15T15:00:00Z'),
  texto: 'Enviar el informe a la Presidencia', responsableId: 'p-luis', responsableNombre: 'Luis Tapia Rojas',
  plazo: null, estado: 'Pendiente', reportadoEn: null, notaReporte: null, ...extra
})

describe('seguimiento de acuerdos', () => {
  const hoy = '2026-11-21'

  it('clasifica por cercanía del plazo', () => {
    const nivel = (plazo: string | null) => clasificar(acuerdo({ plazo }), hoy)
    expect(nivel('2026-11-20')).toMatchObject({ nivel: 'vencido', diasRestantes: -1 })
    expect(nivel('2026-11-21')).toMatchObject({ nivel: 'vence_hoy', diasRestantes: 0 })
    expect(nivel('2026-11-22')).toMatchObject({ nivel: 'vence_pronto', diasRestantes: 1 })
    expect(nivel('2026-11-23')).toMatchObject({ nivel: 'vence_pronto', diasRestantes: 2 })
    expect(nivel('2026-11-24')).toMatchObject({ nivel: 'pendiente', diasRestantes: 3 })
    expect(nivel(null)).toMatchObject({ nivel: 'pendiente', diasRestantes: null })
  })

  it('no recuerda lo que ya está cumplido o cancelado, pero sí lo que está en progreso', () => {
    expect(clasificar(acuerdo({ estado: 'Cumplido' }), hoy)).toBeNull()
    expect(clasificar(acuerdo({ estado: 'Cancelado' }), hoy)).toBeNull()
    expect(clasificar(acuerdo({ estado: 'En Progreso', plazo: '2026-11-20' }), hoy)?.nivel).toBe('vencido')
  })

  it('redacta mensajes en singular y plural con el primer nombre', () => {
    expect(clasificar(acuerdo({ plazo: '2026-11-20' }), hoy)?.mensaje)
      .toBe('Hola Luis: el acuerdo «Enviar el informe a la Presidencia» venció hace 1 día (plazo 2026-11-20). ' +
        '¿Cómo va? Actualiza su estado o avisa si necesitas apoyo.')
    expect(clasificar(acuerdo({ plazo: '2026-11-23' }), hoy)?.mensaje).toContain('vence en 2 días (2026-11-23)')
    expect(clasificar(acuerdo({ plazo: '2026-11-21' }), hoy)?.mensaje).toContain('vence hoy')
    expect(clasificar(acuerdo({ responsableNombre: null }), hoy)?.mensaje).toMatch(/^Hola equipo: sigue pendiente/)
  })

  it('acorta los acuerdos largos dentro del mensaje', () => {
    const mensaje = clasificar(acuerdo({ texto: 'palabra '.repeat(60) }), hoy)?.mensaje ?? ''
    expect(mensaje).toContain('…»')
    expect(mensaje.length).toBeLessThan(300)
  })

  it('ordena del más urgente al menos y resume el cumplimiento por reunión', () => {
    const ahora = new Date('2026-11-21T15:00:00Z')
    const r2 = { reunionId: 'r2', reunionTitulo: 'Consejo anterior', reunionFecha: new Date('2026-11-08T15:00:00Z') }
    const { hoy: hoyLima, recordatorios, resumenes } = construirSeguimiento([
      acuerdo({ acuerdoId: 'a-pend', plazo: null }),
      acuerdo({ acuerdoId: 'a-venc', plazo: '2026-11-18' }),
      acuerdo({ acuerdoId: 'a-hoy', plazo: '2026-11-21' }),
      acuerdo({ acuerdoId: 'a-ok', estado: 'Cumplido', plazo: '2026-11-19' }),
      acuerdo({ acuerdoId: 'b-1', ...r2, estado: 'Cumplido' }),
      acuerdo({ acuerdoId: 'b-2', ...r2, estado: 'En Progreso', plazo: '2026-11-10' }),
      acuerdo({ acuerdoId: 'b-3', ...r2, estado: 'Cancelado' }),
      acuerdo({ acuerdoId: 'b-4', ...r2, estado: 'Pendiente' })
    ], ahora)
    expect(hoyLima).toBe('2026-11-21')
    expect(recordatorios.map((r) => r.acuerdoId)).toEqual(['b-2', 'a-venc', 'a-hoy', 'a-pend', 'b-4'])
    expect(resumenes.map((r) => r.reunionId)).toEqual(['r1', 'r2'])
    expect(resumenes[0]).toMatchObject({ total: 4, cumplidos: 1, pendientes: 3, vencidos: 1,
      porcentajeAtendido: 25, evaluables: 2, porcentajeCumplido: 50, fecha: '2026-11-15' })
    expect(resumenes[1]).toMatchObject({ total: 4, cumplidos: 1, enProgreso: 1, cancelados: 1, pendientes: 1,
      vencidos: 1, porcentajeAtendido: 75, evaluables: 2, porcentajeCumplido: 50 })
  })

  it('limita el resumen a las cinco reuniones más recientes', () => {
    const lista = Array.from({ length: 7 }, (_, i) => acuerdo({ acuerdoId: `a${i}`, reunionId: `r${i}`,
      reunionFecha: new Date(Date.UTC(2026, 9, 1 + i, 15)) }))
    const { resumenes } = construirSeguimiento(lista, new Date('2026-11-21T15:00:00Z'))
    expect(resumenes).toHaveLength(5)
    expect(resumenes[0].reunionId).toBe('r6')
  })
})

describe('estimación de costo', () => {
  const uso = { tokensEntrada: 1000, tokensSalida: 1000, tokensCacheLectura: 0, tokensCacheEscritura: 0 }

  it('calcula con el precio del modelo', () => {
    expect(estimarCostoUsd({ ...uso, modelo: 'claude-opus-5-5' })).toBe(0.024)
    expect(estimarCostoUsd({ ...uso, modelo: 'claude-sonnet-5-5' })).toBe(0.012)
    expect(estimarCostoUsd({ ...uso, modelo: 'claude-haiku-5-5' })).toBe(0.0006)
  })

  it('suma la caché con su propia tarifa', () => {
    expect(estimarCostoUsd({ modelo: 'claude-opus-5-5', tokensEntrada: 0, tokensSalida: 0,
      tokensCacheLectura: 1_000_000, tokensCacheEscritura: 1_000_000 })).toBe(5.2)
  })

  it('un modelo desconocido se estima con el precio más alto para que el tope falle hacia lo seguro', () => {
    const desconocido = estimarCostoUsd({ ...uso, modelo: 'modelo-nuevo' })
    expect(desconocido).toBe(0.048)
    expect(desconocido).toBeGreaterThan(estimarCostoUsd({ ...uso, modelo: 'claude-opus-5-5' }))
  })
})
