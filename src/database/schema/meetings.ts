import {
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid
} from 'drizzle-orm/pg-core'
import { activities } from './activities'
import { catalogItems, people, stakes, users } from './identity'

// Estado de sincronización con un sistema externo: el sistema anterior mentía ("éxito" con id falso).
export const externalSyncStatus = pgEnum('external_sync_status', ['no_sincronizada', 'sincronizada', 'fallida'])
export const taskPriority = pgEnum('task_priority', ['Baja', 'Media', 'Alta', 'Urgente'])
export const taskStatus = pgEnum('task_status', ['Pendiente', 'En Progreso', 'En Revisión', 'Completada'])

export const tasks = pgTable(
  'tasks',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    description: text('description'),
    assigneePersonId: uuid('assignee_person_id').references(() => people.id, { onDelete: 'set null' }),
    activityId: uuid('activity_id').references(() => activities.id, { onDelete: 'set null' }),
    // NULL = tarea del Centro; permite aplicar el alcance aun sin actividad ni acuerdo.
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'restrict' }),
    dueDate: date('due_date'),
    priority: taskPriority('priority').notNull().default('Media'),
    status: taskStatus('status').notNull().default('Pendiente'),
    estimatedHours: numeric('estimated_hours', { precision: 6, scale: 2 }),
    tags: text('tags').array(),
    // Tarjeta de Trello (solo se marca "sincronizada" cuando Trello confirmó de verdad).
    syncStatus: externalSyncStatus('sync_status').notNull().default('no_sincronizada'),
    trelloCardId: text('trello_card_id'),
    trelloCardUrl: text('trello_card_url'),
    trelloListId: text('trello_list_id'),
    trelloSyncedAt: timestamp('trello_synced_at', { withTimezone: true }),
    syncError: text('sync_error'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('tasks_status_idx').on(t.status),
    index('tasks_assignee_idx').on(t.assigneePersonId),
    index('tasks_activity_idx').on(t.activityId),
    index('tasks_stake_idx').on(t.stakeId)
  ]
)

export const meetings = pgTable(
  'meetings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    title: text('title').notNull(),
    startsAt: timestamp('starts_at', { withTimezone: true }).notNull(),
    typeId: uuid('type_id').references(() => catalogItems.id),
    // NULL = reunión del Centro.
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'restrict' }),
    location: text('location'),
    leaderPersonId: uuid('leader_person_id').references(() => people.id, { onDelete: 'set null' }),
    summary: text('summary'),
    nextMeetingOn: date('next_meeting_on'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('meetings_starts_at_idx').on(t.startsAt),
    index('meetings_stake_idx').on(t.stakeId),
    index('meetings_type_idx').on(t.typeId),
    index('meetings_leader_idx').on(t.leaderPersonId)
  ]
)

export const meetingAttendees = pgTable(
  'meeting_attendees',
  {
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' })
  },
  (t) => [primaryKey({ columns: [t.meetingId, t.personId] }), index('meeting_attendees_person_idx').on(t.personId)]
)

// 'Reportado': el responsable dice que ya lo hizo. 'Cumplido' significa VERIFICADO: solo lo fija una persona autorizada.
export const agreementStatus = pgEnum('agreement_status', ['Pendiente', 'En Progreso', 'Reportado', 'Cumplido', 'Cancelado'])

// Acuerdos con responsable REAL (FK) y vínculo a una tarea (→ Trello): el problema central del PFC.
export const agreements = pgTable(
  'agreements',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    meetingId: uuid('meeting_id')
      .notNull()
      .references(() => meetings.id, { onDelete: 'cascade' }),
    text: text('text').notNull(),
    responsiblePersonId: uuid('responsible_person_id').references(() => people.id, { onDelete: 'set null' }),
    deadline: date('deadline'),
    status: agreementStatus('status').notNull().default('Pendiente'),
    taskId: uuid('task_id').references(() => tasks.id, { onDelete: 'set null' }),
    // Quién y cuándo reportó el avance, y quién y cuándo lo verificó (el historial completo queda en la auditoría).
    reportedAt: timestamp('reported_at', { withTimezone: true }),
    reportedBy: uuid('reported_by').references(() => users.id, { onDelete: 'set null' }),
    reportNote: text('report_note'),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedBy: uuid('verified_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('agreements_meeting_idx').on(t.meetingId),
    index('agreements_responsible_idx').on(t.responsiblePersonId),
    index('agreements_task_idx').on(t.taskId)
  ]
)
