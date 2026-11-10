import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'
import { catalogItems, people, stakes, users, wards } from './identity'

export const activityStatus = pgEnum('activity_status', ['Planificada', 'En Curso', 'Finalizada', 'Cancelada'])

export const activities = pgTable(
  'activities',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull().unique(),
    title: text('title').notNull(),
    description: text('description'),
    typeId: uuid('type_id').references(() => catalogItems.id),
    // NULL = actividad del Centro (todas las Estacas).
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'restrict' }),
    startDate: date('start_date'),
    endDate: date('end_date'),
    location: text('location'),
    status: activityStatus('status').notNull().default('Planificada'),
    coordinatorUserId: uuid('coordinator_user_id').references(() => users.id, { onDelete: 'set null' }),
    // Presupuesto estimado. El gastado NO se guarda: se calcula en SQL desde las transacciones.
    budgetEstimated: numeric('budget_estimated', { precision: 12, scale: 2 }),
    // Meta de asistencia: cuántas personas se espera que asistan.
    targetAttendance: integer('target_attendance'),
    objectives: text('objectives').array(),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('activities_stake_idx').on(t.stakeId),
    index('activities_start_date_idx').on(t.startDate),
    index('activities_status_idx').on(t.status),
    index('activities_type_idx').on(t.typeId),
    index('activities_coordinator_idx').on(t.coordinatorUserId)
  ]
)

// Voluntarios asignados a una actividad (antes: arreglo de ids de texto sin integridad).
export const activityAssignments = pgTable(
  'activity_assignments',
  {
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    roleLabel: text('role_label')
  },
  (t) => [primaryKey({ columns: [t.activityId, t.personId] }), index('activity_assignments_person_idx').on(t.personId)]
)

export const activityChecklistItems = pgTable(
  'activity_checklist_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    isDone: boolean('is_done').notNull().default(false),
    position: integer('position').notNull().default(0)
  },
  (t) => [index('activity_checklist_activity_idx').on(t.activityId)]
)

export const attendanceStatus = pgEnum('attendance_status', ['Presente', 'Tarde', 'Ausente', 'Justificado'])

export const attendance = pgTable(
  'attendance',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    sessionDate: date('session_date').notNull(),
    // Barrio de la persona EN ESE MOMENTO (si luego cambia de barrio, el histórico no se altera).
    wardId: uuid('ward_id').references(() => wards.id, { onDelete: 'set null' }),
    status: attendanceStatus('status').notNull(),
    // Confirmó que asistiría (los reportes distinguen Confirmaron de Asistencia real).
    confirmed: boolean('confirmed').notNull().default(false),
    notes: text('notes'),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('attendance_activity_person_session_unique').on(t.activityId, t.personId, t.sessionDate),
    index('attendance_person_idx').on(t.personId),
    index('attendance_session_idx').on(t.sessionDate),
    index('attendance_ward_idx').on(t.wardId)
  ]
)

// Reporte guardado: instantánea inmutable (aquí SÍ corresponde jsonb: es un registro histórico).
// Sin DNI ni nombres: solo agregados por barrio.
export const attendanceReports = pgTable(
  'attendance_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    sessionDate: date('session_date').notNull(),
    totalExpected: integer('total_expected').notNull().default(0),
    totalPresent: integer('total_present').notNull().default(0),
    totalConfirmed: integer('total_confirmed').notNull().default(0),
    attendancePercentage: numeric('attendance_percentage', { precision: 5, scale: 2 }).notNull().default('0'),
    wardBreakdown: jsonb('ward_breakdown').notNull().default([]),
    notes: text('notes'),
    generatedBy: uuid('generated_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('attendance_reports_activity_idx').on(t.activityId)]
)

// Documento que sustenta la asistencia de una actividad (hoja de firmas escaneada, Excel, foto).
// El archivo vive en almacenamiento privado; aquí solo su clave y los datos para mostrarlo.
export const attendanceDocuments = pgTable(
  'attendance_documents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    activityId: uuid('activity_id')
      .notNull()
      .references(() => activities.id, { onDelete: 'cascade' }),
    fileKey: text('file_key').notNull().unique(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    // Total de asistentes que declara el documento (no se mezcla con los registros individuales de `attendance`).
    reportedAttendees: integer('reported_attendees').notNull(),
    notes: text('notes'),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    check('attendance_documents_size_positive', sql`${t.sizeBytes} > 0`),
    check('attendance_documents_attendees_non_negative', sql`${t.reportedAttendees} >= 0`),
    index('attendance_documents_activity_idx').on(t.activityId)
  ]
)
