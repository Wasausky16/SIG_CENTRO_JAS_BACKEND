import { randomUUID } from 'node:crypto'
import type { DocumentProtector } from '../../src/modules/proteccion-datos/application/ports/document-protector'
import { choice, date, list, money, plain, SOURCE_TABLES, type Operation, type Report, type Row, type Source } from './types'

const PARTICIPANT = ['Activo', 'Menos Activo', 'Investigador', 'Nuevo Ingreso', 'Graduado']
const VOLUNTEER = ['Activo', 'En Pausa', 'Inactivo']
const ACTIVITY = ['Planificada', 'En Curso', 'Finalizada', 'Cancelada']
const ATTENDANCE = ['Presente', 'Tarde', 'Ausente', 'Justificado']
const PAYMENT = ['Transferencia Bancaria', 'Billetera Digital', 'Efectivo', 'Tarjeta']
const PRIORITY = ['Baja', 'Media', 'Alta', 'Urgente']
const TASK = ['Pendiente', 'En Progreso', 'En Revisión', 'Completada']

function jsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try { return JSON.parse(value) as unknown } catch { return null }
}

function checklist(value: unknown): { label: string; isDone: boolean; position: number }[] | null {
  if (value == null) return []
  const parsed = jsonValue(value)
  if (!Array.isArray(parsed)) return null
  const items: { label: string; isDone: boolean; position: number }[] = []
  for (const [position, item] of parsed.entries()) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null
    const row = item as Row
    const label = plain(row.text)
    if (!label || typeof row.completed !== 'boolean') return null
    items.push({ label, isDone: row.completed, position })
  }
  return items
}

export function plan(source: Source, target: Record<string, Row[]>, docs: Map<string, string>, protector: DocumentProtector, dryRun: boolean): { report: Report; operations: Operation[] } {
  const report: Report = { dry_run: dryRun, tablas: {}, rechazos: [] }
  const operations: Operation[] = []
  for (const table of SOURCE_TABLES) report.tablas[table] = { leidas: source[table].length, creadas: 0, fusionadas: 0, rechazadas: 0 }
  const counted = new Map<string, 'creadas' | 'fusionadas' | 'rechazadas'>()
  const count = (table: string, rowId: string, state: 'creadas' | 'fusionadas' | 'rechazadas') => {
    const key = `${table}:${rowId}`
    if (counted.has(key)) return
    counted.set(key, state)
    report.tablas[table][state]++
  }
  const indexed = new Map<string, Set<string>>()
  for (const [table, rows] of Object.entries(target)) indexed.set(table, new Set(rows.map((r) =>
    table === 'activity_assignments' ? `${r.activity_id}:${r.person_id}` :
      table === 'activity_checklist_items' ? `${r.activity_id}:${r.position}` :
      table === 'meeting_attendees' ? `${r.meeting_id}:${r.person_id}` : String(r.id ?? r.person_id ?? '')
  )))
  const has = (table: string, id: string) => indexed.get(table)?.has(id) ?? false
  const add = (table: string, id: string, values: Row, sourceTable: string, legacyId = String(values.id ?? values.person_id)) => {
    if (has(table, id)) { count(sourceTable, legacyId, 'fusionadas'); return }
    indexed.get(table)?.add(id)
    operations.push({ table, values })
    count(sourceTable, legacyId, 'creadas')
  }
  const reject = (table: string, row: Row, motivo: string, leader = false) => {
    count(table, String(row.id ?? ''), 'rechazadas')
    report.rechazos.push({ tabla: table, legacy_id: String(row.id ?? ''), motivo,
      ...(leader ? { rol: String(row.role ?? ''), barrio: String(row.barrio ?? '') } : {}) })
  }
  const base = target.stakes.find((r) => String(r.code).toLowerCase() === 'pau')
  if (!base) throw new Error('Falta la Estaca PAU; ejecuta db:seed:estructura primero')
  const stake = String(base.id)
  const wards = new Map(target.wards.filter((r) => r.stake_id === stake).map((r) => [String(r.name).toLowerCase(), String(r.id)]))
  const catalog = new Map(target.catalog_items.map((r) => [`${r.kind}:${String(r.label).toLowerCase()}`, String(r.id)]))
  const cat = (kind: string, value: unknown) => value == null ? null : catalog.get(`${kind}:${String(value).toLowerCase()}`) ?? null
  const ward = (value: unknown) => value == null ? null : wards.get(String(value).toLowerCase()) ?? null
  const peopleByHash = new Map(target.people.map((r) => [String(r.document_number_hash), String(r.id)]))
  const personByLegacy = new Map<string, string>()
  const contact = (value: unknown): Row => {
    const parsed = jsonValue(value)
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as Row : {}
  }
  const person = (table: string, row: Row, document: unknown, profile: 'participant' | 'volunteer' | 'leader'): string | null => {
    const dni = plain(document)
    if (!dni) { reject(table, row, 'sin_documento', profile === 'leader'); return null }
    if (!protector.validateDni(dni)) { reject(table, row, 'documento_invalido', profile === 'leader'); return null }
    const name = plain(row.name)
    if (!name) { reject(table, row, 'nombre_invalido', profile === 'leader'); return null }
    if (row.emergency_contact != null && jsonValue(row.emergency_contact) === null) {
      reject(table, row, 'contacto_emergencia_invalido', profile === 'leader'); return null
    }
    const barrio = row.barrio == null ? null : ward(row.barrio)
    if (row.barrio != null && !barrio) { reject(table, row, 'barrio_sin_equivalencia', profile === 'leader'); return null }
    const hash = protector.blindIndex(dni)
    let id = peopleByHash.get(hash)
    if (!id) {
      id = randomUUID()
      peopleByHash.set(hash, id)
      const emergency = contact(row.emergency_contact)
      const relationship = plain(emergency.relationship)
      const notes = [plain(row.notes), relationship ? `Relación del contacto de emergencia: ${relationship}` : null]
        .filter(Boolean).join('\n') || null
      operations.push({ table: 'people', values: {
        id, full_name: name, document_number_encrypted: protector.encrypt(dni),
        document_number_hash: hash, phone: plain(row.phone), email: plain(row.email),
        birth_date: date(row.birth_date), address: plain(row.address), stake_id: stake,
        ward_id: barrio, notes, emergency_contact_name: plain(emergency.name),
        emergency_contact_phone: plain(emergency.phone)
      } })
    }
    personByLegacy.set(String(row.id), id)
    return id
  }

  for (const row of source.jas_participants) {
    const status = choice(row.status, PARTICIPANT)
    if (!status) { reject('jas_participants', row, 'estado_invalido'); continue }
    const id = person('jas_participants', row, row.dni, 'participant')
    if (id) add('participant_profiles', id, { person_id: id, is_member: true, talents: list(row.talents_skills) }, 'jas_participants', String(row.id))
    if (id && plain(row.photo_url)) reject('jas_participants', row, 'foto_url_sin_objeto_privado')
  }
  for (const row of source.volunteers) {
    const status = choice(row.status, VOLUNTEER)
    const area = cat('volunteer_area', row.area)
    const role = cat('volunteer_role', row.role)
    if (!status || (row.area != null && !area) || (row.role != null && !role)) { reject('volunteers', row, 'catalogo_sin_equivalencia'); continue }
    const id = person('volunteers', row, row.dni, 'volunteer')
    if (id) add('volunteer_profiles', id, { person_id: id, status, area_id: area, role_id: role,
      skills: list(row.skills), availability: plain(row.availability), joined_on: date(row.joined_date) }, 'volunteers', String(row.id))
    if (id && plain(row.avatar_url)) reject('volunteers', row, 'foto_url_sin_objeto_privado')
  }
  const positions = new Map(target.leadership_positions.map((r) => [String(r.name).toLowerCase(), String(r.id)]))
  const scopeForRole = (role: string): 'centro' | 'estaca' | 'barrio' =>
    role === 'Líder JAS de Barrio' ? 'barrio' : role.includes('Estaca') ? 'estaca' : 'centro'
  for (const row of source.stake_leaders) {
    const id = String(row.id)
    const document = docs.get(id)
    if (!document) { reject('stake_leaders', row, 'sin_documento', true); continue }
    const role = plain(row.role)
    if (!role) { reject('stake_leaders', row, 'cargo_sin_equivalencia', true); continue }
    const personId = person('stake_leaders', row, document, 'leader')
    if (!personId) continue
    let position = positions.get(role.toLowerCase())
    if (!position) {
      position = randomUUID()
      positions.set(role.toLowerCase(), position)
      operations.push({ table: 'leadership_positions', values: { id: position, name: role, scope: scopeForRole(role), authority_level: row.authority_level } })
    }
    add('leader_assignments', id, { id, person_id: personId, position_id: position,
      stake_id: stake, ward_id: ward(row.barrio), is_active: row.is_active !== false }, 'stake_leaders')
    if (plain(row.photo_url)) reject('stake_leaders', row, 'foto_url_sin_objeto_privado', true)
  }

  for (const row of source.activities) {
    const id = String(row.id)
    const status = choice(row.status, ACTIVITY)
    const type = cat('activity_type', row.type)
    const items = checklist(row.checklist)
    if (!plain(row.code) || !plain(row.title) || !status || (row.type != null && !type) || !items) {
      reject('activities', row, 'datos_invalidos'); continue
    }
    add('activities', id, { id, code: row.code, title: row.title, description: row.description,
      type_id: type, stake_id: stake, start_date: date(row.start_date), end_date: date(row.end_date),
      location: row.location, status, budget_estimated: row.budget_estimated,
      target_beneficiaries: row.target_beneficiaries, objectives: row.objectives, approvals: row.approvals,
      created_at: row.created_at, updated_at: row.updated_at }, 'activities')
    for (const item of items) {
      const existing = target.activity_checklist_items.find((r) => r.activity_id === id && r.position === item.position)
      if (existing) {
        if (existing.label !== item.label || existing.is_done !== item.isDone) reject('activities', row, 'checklist_divergente')
      } else operations.push({ table: 'activity_checklist_items', values: {
        id: randomUUID(), activity_id: id, label: item.label, is_done: item.isDone, position: item.position
      } })
    }
    for (const legacy of list(row.assigned_volunteer_ids)) {
      const personId = personByLegacy.get(String(legacy))
      if (!personId) { reject('activities', { id: row.id }, 'voluntario_asignado_sin_equivalencia'); continue }
      const key = `${id}:${personId}`
      if (!has('activity_assignments', key)) {
        indexed.get('activity_assignments')?.add(key)
        operations.push({ table: 'activity_assignments', values: { activity_id: id, person_id: personId } })
      }
    }
  }
  for (const row of source.attendance) {
    const personId = personByLegacy.get(String(row.participant_id))
    const status = choice(row.status, ATTENDANCE)
    const session = date(row.date)
    if (!has('activities', String(row.activity_id)) || !personId || !status || !session) { reject('attendance', row, 'referencia_o_estado_invalido'); continue }
    add('attendance', String(row.id), { id: row.id, activity_id: row.activity_id, person_id: personId,
      session_date: session, ward_id: ward(row.barrio), status, notes: row.notes,
      created_at: row.created_at, updated_at: row.updated_at }, 'attendance')
  }
  for (const row of source.suppliers) {
    const id = String(row.id)
    const category = cat('supplier_category', row.category)
    if (!plain(row.name) || !plain(row.contact_person) || !plain(row.phone) || (row.category != null && !category)) { reject('suppliers', row, 'datos_invalidos'); continue }
    add('suppliers', id, { id, name: row.name, contact_person: row.contact_person, phone: row.phone,
      email: row.email, category_id: category, address: row.address, tax_id: row.ruc_or_dni,
      rating: row.rating, notes: row.notes, created_at: row.created_at, updated_at: row.updated_at }, 'suppliers')
  }
  for (const row of source.supplier_pricing_items) {
    if (!has('suppliers', String(row.supplier_id)) || !plain(row.service) || !money(row.price) || !plain(row.unit)) { reject('supplier_pricing_items', row, 'referencia_o_precio_invalido'); continue }
    add('supplier_pricing_items', String(row.id), { id: row.id, supplier_id: row.supplier_id, service: row.service,
      price: row.price, unit: row.unit }, 'supplier_pricing_items')
  }
  for (const row of source.finances) {
    const type = choice(row.type, ['Ingreso', 'Egreso'])
    const method = choice(row.payment_method, PAYMENT)
    const category = cat('finance_category', row.category)
    if (!type || !method || !category || !money(row.amount, true) || !date(row.date) || !plain(row.description) ||
      (row.activity_id && !has('activities', String(row.activity_id)))) { reject('finances', row, 'datos_o_referencia_invalidos'); continue }
    add('financial_transactions', String(row.id), { id: row.id, type, category_id: category,
      amount: row.amount, occurred_on: date(row.date), description: row.description, activity_id: row.activity_id,
      stake_id: stake, payment_method: method, receipt_number: row.receipt_number,
      created_at: row.created_at, updated_at: row.updated_at }, 'finances')
  }
  for (const row of source.weekly_meetings) {
    const id = String(row.id)
    const day = date(row.date)
    const hour = plain(row.time)
    const time = hour && /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?/.exec(hour)
    const type = cat('meeting_type', row.type)
    if (!plain(row.title)) { reject('weekly_meetings', row, 'titulo_invalido'); continue }
    if (!day) { reject('weekly_meetings', row, 'fecha_invalida'); continue }
    if (!time || Number(time[1]) > 23) { reject('weekly_meetings', row, 'hora_invalida'); continue }
    if (!type) { reject('weekly_meetings', row, 'tipo_sin_equivalencia'); continue }
    add('meetings', id, { id, title: row.title, starts_at: `${day}T${time[1].padStart(2, '0')}:${time[2]}:00-05:00`,
      type_id: type, stake_id: stake, location: row.location, summary: [row.summary, `Horario legado: ${hour}`].filter(Boolean).join('\n'),
      next_meeting_on: date(row.next_meeting_date), created_at: row.created_at,
      updated_at: row.updated_at }, 'weekly_meetings')
    for (const legacy of list(row.attendees)) {
      const personId = personByLegacy.get(String(legacy))
      if (!personId) { reject('weekly_meetings', { id: row.id }, 'asistente_sin_equivalencia'); continue }
      const key = `${id}:${personId}`
      if (!has('meeting_attendees', key)) {
        indexed.get('meeting_attendees')?.add(key)
        operations.push({ table: 'meeting_attendees', values: { meeting_id: id, person_id: personId } })
      }
    }
    if (plain(row.leader_in_charge)) reject('weekly_meetings', { id: row.id }, 'lider_textual_no_verificable')
  }
  for (const row of source.tasks) {
    const id = String(row.id)
    const priority = choice(row.priority, PRIORITY)
    const status = choice(row.status, TASK)
    const assignee = row.assigned_volunteer_id ? personByLegacy.get(String(row.assigned_volunteer_id)) : null
    if (!plain(row.title) || !priority || !status ||
      (row.assigned_volunteer_id && !assignee) || (row.activity_id && !has('activities', String(row.activity_id)))) { reject('tasks', row, 'datos_o_referencia_invalidos'); continue }
    const card = plain(row.trello_card_id)
    add('tasks', id, { id, title: row.title, description: row.description,
      assignee_person_id: assignee, activity_id: row.activity_id, stake_id: stake,
      due_date: date(row.due_date), priority, status, estimated_hours: row.estimated_hours,
      tags: row.tags, sync_status: 'no_sincronizada', trello_card_id: null,
      trello_card_url: null, trello_list_id: null, trello_synced_at: null,
      created_at: row.created_at, updated_at: row.updated_at }, 'tasks')
    if (card) reject('tasks', { id: row.id }, 'trello_no_verificado')
  }
  for (const row of source.meeting_agreements) {
    const id = String(row.id)
    if (!has('meetings', String(row.meeting_id)) || !plain(row.text)) { reject('meeting_agreements', row, 'reunion_o_texto_invalido'); continue }
    add('agreements', id, { id, meeting_id: row.meeting_id, text: row.text,
      deadline: date(row.deadline), status: row.completed ? 'Cumplido' : 'Pendiente' },
    'meeting_agreements')
    if (plain(row.leader_responsible)) reject('meeting_agreements', { id: row.id }, 'responsable_textual_no_verificable')
  }
  return { report, operations }
}
