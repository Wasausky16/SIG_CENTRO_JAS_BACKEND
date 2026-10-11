import { AesDocumentProtector } from '../../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import { plan } from '../../scripts/etl/planner'
import { SOURCE_TABLES, type Row, type Source } from '../../scripts/etl/types'

const protector = new AesDocumentProtector({
  APP_ENCRYPTION_KEY: 'clave-sintetica-de-pruebas-de-32-caracteres',
  DOCUMENT_PEPPER: 'indice-sintetico-de-pruebas-de-32-caracteres'
})
const leaderId = '00000000-0000-4000-8000-000000000019'
const participantId = '00000000-0000-4000-8000-000000000001'
const volunteerId = '00000000-0000-4000-8000-000000000002'
const stakeId = '00000000-0000-4000-8000-000000000100'
const wardId = '00000000-0000-4000-8000-000000000101'

function source(): Source {
  const result = {} as Source
  for (const table of SOURCE_TABLES) result[table] = []
  result.jas_participants.push({ id: participantId, name: 'Persona Sintética', dni: '12345678',
    barrio: 'Paucarpata', status: 'Activo' })
  result.volunteers.push({ id: volunteerId, name: 'Persona Sintética', dni: '12345678',
    status: 'Activo', area: null, role: null })
  result.stake_leaders.push({ id: leaderId, name: 'Persona Sintética', role: 'Líder JAS de Barrio',
    barrio: 'Paucarpata', is_active: true })
  return result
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

describe('ETL legado: decisión sobre DNI', () => {
  it('rechaza líder sin mapa y fusiona perfiles del mismo DNI', () => {
    const { report, operations } = plan(source(), target(), new Map(), protector, true)
    expect(report.rechazos).toEqual([{ tabla: 'stake_leaders', legacy_id: leaderId,
      motivo: 'sin_documento', rol: 'Líder JAS de Barrio', barrio: 'Paucarpata' }])
    expect(operations.filter((operation) => operation.table === 'people')).toHaveLength(1)
    expect(operations.some((operation) => operation.table === 'participant_profiles')).toBe(true)
    expect(operations.some((operation) => operation.table === 'volunteer_profiles')).toBe(true)
    expect(JSON.stringify(report)).not.toContain('12345678')
  })

  it('agrega cargo a persona existente con DNI verificado', () => {
    const first = plan(source(), target(), new Map(), protector, true)
    const existing = target()
    for (const operation of first.operations) existing[operation.table].push(operation.values)
    const mapped = plan(source(), existing, new Map([[leaderId, '12345678']]), protector, true)
    expect(mapped.operations.filter((operation) => operation.table === 'people')).toHaveLength(0)
    expect(mapped.operations.some((operation) => operation.table === 'leader_assignments')).toBe(true)
    expect(mapped.report.tablas.stake_leaders.creadas).toBe(1)
    for (const operation of mapped.operations) existing[operation.table].push(operation.values)
    const repeated = plan(source(), existing, new Map([[leaderId, '12345678']]), protector, true)
    expect(repeated.operations).toHaveLength(0)
    expect(repeated.report.tablas.stake_leaders.fusionadas).toBe(1)
  })

  it('rechaza DNI inválido sin incluirlo en el reporte', () => {
    const { report, operations } = plan(source(), target(), new Map([[leaderId, 'ABCxyz']]), protector, true)
    expect(report.rechazos.some((r) => r.motivo === 'documento_invalido')).toBe(true)
    expect(operations.some((operation) => operation.table === 'leader_assignments')).toBe(false)
    expect(JSON.stringify(report)).not.toContain('ABCxyz')
  })

  it('migra checklist y evita duplicarlo en la siguiente planificación', () => {
    const data = source()
    const activityId = '00000000-0000-4000-8000-000000000020'
    data.activities.push({ id: activityId, code: 'ACT-TEST', title: 'Actividad sintética',
      status: 'Planificada', checklist: JSON.stringify([{ id: 'origen-1', text: 'Preparar sala', completed: true }]) })
    const existing = target()
    const first = plan(data, existing, new Map(), protector, true)
    const item = first.operations.find((operation) => operation.table === 'activity_checklist_items')
    expect(item?.values).toMatchObject({ activity_id: activityId, label: 'Preparar sala',
      is_done: true, position: 0 })
    for (const operation of first.operations) existing[operation.table].push(operation.values)
    const repeated = plan(data, existing, new Map(), protector, true)
    expect(repeated.operations.filter((operation) => operation.table === 'activity_checklist_items')).toHaveLength(0)
  })
})
