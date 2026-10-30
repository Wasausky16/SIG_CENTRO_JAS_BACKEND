import { ACTIVIDADES, ACUERDOS, ASISTENCIA, CARGOS, MOVIMIENTOS, PERSONAS, REUNIONES, USUARIOS } from '../scripts/demo/datos'
import { ESTACAS } from '../scripts/estructura/estacas'
import { AesDocumentProtector } from '../src/modules/proteccion-datos/infrastructure/aes-document-protector'

// Los datos de demostración alimentan una BD real: sus referencias cruzadas deben ser coherentes.
describe('datos de demostración', () => {
  const personas = new Set(PERSONAS.map((p) => p.clave))
  const actividades = new Set(ACTIVIDADES.map((a) => a.clave))
  const reuniones = new Set(REUNIONES.map((r) => r.clave))
  const protector = new AesDocumentProtector({ APP_ENCRYPTION_KEY: 'a'.repeat(32), DOCUMENT_PEPPER: 'b'.repeat(32) })

  it('solo la Presidencia tiene documento, sintético, válido y sin repetir', () => {
    const conDocumento = PERSONAS.filter((p) => p.dni)
    const presidencia = new Set(CARGOS.filter((c) => c.cargo.endsWith('del Centro JAS')).map((c) => c.persona))
    expect(conDocumento.map((p) => p.clave).sort()).toEqual([...presidencia].sort())
    const dnis = conDocumento.map((p) => p.dni!)
    expect(new Set(dnis).size).toBe(dnis.length)
    for (const dni of dnis) {
      expect(protector.validate('DNI', dni)).toBe(true)
      expect(dni.startsWith('9000')).toBe(true)
    }
    expect(new Set(PERSONAS.map((p) => p.clave)).size).toBe(PERSONAS.length)
  })

  it('referencia solo personas, actividades y reuniones que existen', () => {
    for (const a of ACTIVIDADES) a.voluntarios.forEach((p) => expect(personas.has(p)).toBe(true))
    for (const [act, filas] of Object.entries(ASISTENCIA)) {
      expect(actividades.has(act)).toBe(true)
      const ids = filas.map(([p]) => p)
      expect(new Set(ids).size).toBe(ids.length)
      ids.forEach((p) => expect(personas.has(p)).toBe(true))
    }
    for (const m of MOVIMIENTOS) if (m.actividad) expect(actividades.has(m.actividad)).toBe(true)
    for (const c of CARGOS) expect(personas.has(c.persona)).toBe(true)
    for (const r of REUNIONES) [r.lider, ...r.asistentes].forEach((p) => expect(personas.has(p)).toBe(true))
    for (const a of ACUERDOS) {
      expect(reuniones.has(a.reunion)).toBe(true)
      expect(personas.has(a.responsable)).toBe(true)
      if (a.tarea?.actividad) expect(actividades.has(a.tarea.actividad)).toBe(true)
    }
    for (const u of USUARIOS) if (u.persona) expect(personas.has(u.persona)).toBe(true)
  })

  it('las reuniones y los acuerdos son solo de la Presidencia', () => {
    const presidencia = new Set<string>(CARGOS.filter((c) => c.cargo.endsWith('del Centro JAS')).map((c) => c.persona))
    expect(presidencia.size).toBeGreaterThan(1)
    for (const r of REUNIONES) [r.lider, ...r.asistentes].forEach((p) => expect(presidencia.has(p)).toBe(true))
    for (const a of ACUERDOS) expect(presidencia.has(a.responsable)).toBe(true)
  })

  it('usa solo Estacas y barrios reales de la estructura, y hay participantes en las 7 Estacas', () => {
    const barrios = new Map(ESTACAS.map((e) => [e.codigo, new Set(e.barrios)]))
    expect(ESTACAS.map((e) => e.nombre)).toEqual(
      ['Central', 'Manuel Prado', 'Hunter', 'Umacollo', 'Zamacola', 'Selva Alegre', 'Paucarpata'])
    for (const p of PERSONAS) expect(barrios.get(p.estaca ?? 'PAU')?.has(p.barrio)).toBe(true)
    for (const c of CARGOS) if (c.barrio) expect(barrios.get('PAU')?.has(c.barrio)).toBe(true)
    expect(new Set(PERSONAS.map((p) => p.estaca ?? 'PAU')).size).toBe(7)
  })

  it('mantiene importes positivos, claves únicas y un usuario por rol', () => {
    for (const m of MOVIMIENTOS) expect(Number(m.monto)).toBeGreaterThan(0)
    expect(new Set(ACTIVIDADES.map((a) => a.codigo)).size).toBe(ACTIVIDADES.length)
    expect(new Set(USUARIOS.map((u) => u.rol)).size).toBe(USUARIOS.length)
    expect(new Set(ACUERDOS.map((a) => a.clave)).size).toBe(ACUERDOS.length)
  })
})
