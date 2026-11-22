import { esVerificador, limpiarNota, MAX_NOTA, puedeReportar, puedeVerificar } from '../src/modules/reuniones/domain/verificacion'
import { construirSeguimiento, type AcuerdoSeguimiento } from '../src/modules/asistente/domain/seguimiento'

const ANA = 'p-ana'
const LUIS = 'p-luis'

describe('quién puede reportar un acuerdo', () => {
  it('el responsable lo reporta; presidencia y administración pueden hacerlo en su nombre; otro editor no', () => {
    expect(puedeReportar('coordinador', LUIS, LUIS)).toBe(true)
    expect(puedeReportar('presidenta', null, LUIS)).toBe(true)
    expect(puedeReportar('vicepresidente', ANA, LUIS)).toBe(true)
    expect(puedeReportar('admin', null, LUIS)).toBe(true)
    expect(puedeReportar('coordinador', ANA, LUIS)).toBe(false)
    expect(puedeReportar('coordinador', null, LUIS)).toBe(false)
    expect(puedeReportar('coordinador', null, null)).toBe(false)
  })
})

describe('quién puede verificar un acuerdo', () => {
  it('solo presidencia o administración', () => {
    expect(['admin', 'presidenta', 'vicepresidente'].every(esVerificador)).toBe(true)
    expect(['coordinador', 'voluntario', 'lectura'].some(esVerificador)).toBe(false)
    expect(puedeVerificar('coordinador', ANA, LUIS)).toBe(false)
  })

  it('nadie verifica su propio acuerdo, salvo la administración técnica', () => {
    expect(puedeVerificar('presidenta', LUIS, LUIS)).toBe(false)
    expect(puedeVerificar('vicepresidente', LUIS, LUIS)).toBe(false)
    expect(puedeVerificar('admin', LUIS, LUIS)).toBe(true)
    expect(puedeVerificar('presidenta', ANA, LUIS)).toBe(true)
    expect(puedeVerificar('presidenta', null, LUIS)).toBe(true)
  })
})

describe('nota del reporte', () => {
  it('se limpia, se acota y la vacía es nula', () => {
    expect(limpiarNota('  Ya lo hice  ')).toBe('Ya lo hice')
    expect(limpiarNota('   ')).toBeNull()
    expect(limpiarNota(null)).toBeNull()
    expect(limpiarNota(undefined)).toBeNull()
    expect(limpiarNota('x'.repeat(MAX_NOTA + 50))).toHaveLength(MAX_NOTA)
  })
})

const AHORA = new Date('2026-11-22T15:00:00Z')
const acuerdo = (extra: Partial<AcuerdoSeguimiento>): AcuerdoSeguimiento => ({ acuerdoId: crypto.randomUUID(), reunionId: 'r1',
  reunionTitulo: 'Consejo semanal', reunionFecha: new Date('2026-11-15T15:00:00Z'), texto: 'Llamar a la persona',
  responsableId: LUIS, responsableNombre: 'Luis Tapia', plazo: '2026-11-20', estado: 'Pendiente', reportadoEn: null, notaReporte: null, ...extra })

describe('cumplimiento: verificados sobre evaluables', () => {
  it('un acuerdo reportado todavía no cuenta como cumplido y se lista para verificar', () => {
    const r = construirSeguimiento([acuerdo({ estado: 'Reportado', reportadoEn: new Date('2026-11-21T10:00:00Z'), notaReporte: 'Listo' })], AHORA)
    expect(r.resumenes[0]).toMatchObject({ cumplidos: 0, porVerificar: 1, evaluables: 1, porcentajeCumplido: 0 })
    expect(r.recordatorios).toHaveLength(0)
    expect(r.porVerificar).toEqual([expect.objectContaining({ responsableNombre: 'Luis Tapia', nota: 'Listo', reportadoEn: '2026-11-21T10:00:00.000Z' })])
  })

  it('solo un acuerdo verificado suma; los cancelados y los que aún no vencen no se evalúan', () => {
    const r = construirSeguimiento([
      acuerdo({ estado: 'Cumplido' }), // evaluable, verificado
      acuerdo({ estado: 'Pendiente', plazo: '2026-11-20' }), // evaluable: venció y no se hizo
      acuerdo({ estado: 'Pendiente', plazo: '2026-12-30' }), // aún no vence: no se evalúa
      acuerdo({ estado: 'En Progreso', plazo: null }), // sin plazo ni reporte: no se evalúa
      acuerdo({ estado: 'Cancelado' }) // cancelado: no se evalúa
    ], AHORA)
    expect(r.resumenes[0]).toMatchObject({ total: 5, cumplidos: 1, evaluables: 2, porcentajeCumplido: 50 })
  })

  it('sin acuerdos evaluables el porcentaje es 0, no una división por cero', () => {
    const r = construirSeguimiento([acuerdo({ estado: 'Pendiente', plazo: '2026-12-30' })], AHORA)
    expect(r.resumenes[0]).toMatchObject({ evaluables: 0, porcentajeCumplido: 0 })
  })

  it('los reportados más antiguos van primero', () => {
    const r = construirSeguimiento([
      acuerdo({ estado: 'Reportado', texto: 'B', reportadoEn: new Date('2026-11-21T10:00:00Z') }),
      acuerdo({ estado: 'Reportado', texto: 'A', reportadoEn: new Date('2026-11-19T10:00:00Z') })
    ], AHORA)
    expect(r.porVerificar.map((p) => p.texto)).toEqual(['A', 'B'])
  })
})
