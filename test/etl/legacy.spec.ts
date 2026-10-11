import { randomUUID } from 'node:crypto'
import { AesDocumentProtector } from '../../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import { plan } from '../../scripts/etl/planner'
import { SOURCE_TABLES, type Row, type Source } from '../../scripts/etl/types'

const protector = new AesDocumentProtector({
  APP_ENCRYPTION_KEY: 'clave-sintetica-para-pruebas-de-etl-12345',
  DOCUMENT_PEPPER: 'pepper-sintetico-para-pruebas-de-etl-12345'
})
const stakeId = randomUUID()
const wardId = randomUUID()
const leaderId = randomUUID()
const participantId = randomUUID()
const dni = '12345678'

function source(): Source {
  const out = {} as Source
  for (const table of SOURCE_TABLES) out[table] = []
  out.stake_leaders = [{ id: leaderId, name: 'Líder Sintética', barrio: 'Paucarpata', role: 'Líder JAS de Barrio', is_active: true }]
  return out
}

function target(): Record<string, Row[]> {
  return {
    stakes: [{ id: stakeId, code: 'PAU' }], wards: [{ id: wardId, stake_id: stakeId, name: 'Paucarpata' }],
    catalog_items: [], leadership_positions: [], people: [], participant_profiles: [],
    volunteer_profiles: [], leader_assignments: [], activities: [], activity_assignments: [],
    activity_checklist_items: [], attendance: [], financial_transactions: [], suppliers: [],
    supplier_pricing_items: [], meetings: [], meeting_attendees: [], agreements: [], tasks: []
  }
}

describe('ETL legado: DNI de líderes', () => {
  it('rechaza sin mapa sin divulgar datos personales', () => {
    const result = plan(source(), target(), new Map(), protector, true)
    expect(result.report.rechazos).toEqual([{ tabla: 'stake_leaders', legacy_id: leaderId,
      motivo: 'sin_documento', rol: 'Líder JAS de Barrio', barrio: 'Paucarpata' }])
    expect(JSON.stringify(result.report)).not.toContain('Líder Sintética')
    expect(result.operations).toHaveLength(0)
  })

  it('crea persona cifrada y cargo con documento verificado', () => {
    const result = plan(source(), target(), new Map([[leaderId, dni]]), protector, true)
    const person = result.operations.find((op) => op.table === 'people')!
    expect(person.values.document_number_encrypted).not.toBe(dni)
    expect(protector.decrypt(String(person.values.document_number_encrypted))).toBe(dni)
    expect(result.operations.some((op) => op.table === 'leader_assignments')).toBe(true)
    expect(JSON.stringify(result.report)).not.toContain(dni)
  })

  it('reutiliza persona existente y fusiona perfiles por DNI', () => {
    const data = source()
    data.jas_participants = [{ id: participantId, name: 'Persona Sintética', dni, status: 'Activo', barrio: 'Paucarpata' }]
    const result = plan(data, target(), new Map([[leaderId, dni]]), protector, true)
    expect(result.operations.filter((op) => op.table === 'people')).toHaveLength(1)
    const personId = result.operations.find((op) => op.table === 'people')!.values.id
    expect(result.operations.find((op) => op.table === 'leader_assignments')!.values.person_id).toBe(personId)
    expect(result.operations.find((op) => op.table === 'participant_profiles')!.values.person_id).toBe(personId)
  })

  it('rechaza DNI inválido y no deja cargos huérfanos', () => {
    const result = plan(source(), target(), new Map([[leaderId, '123']]), protector, true)
    expect(result.report.rechazos[0].motivo).toBe('documento_invalido')
    expect(result.operations).toHaveLength(0)
  })
})
