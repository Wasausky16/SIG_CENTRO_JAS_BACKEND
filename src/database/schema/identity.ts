import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  type AnyPgColumn,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core'
import { USER_ROLES } from '../../modules/auth/domain/auth.domain'

// ─── Estructura territorial ────────────────────────────────────────────────────────────────────────

// Estaca: unidad jurisdiccional. El Centro JAS Arequipa agrupa 7. Es el eje de alcance de permisos.
export const stakes = pgTable(
  'stakes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    code: text('code').notNull(),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('stakes_name_unique').on(sql`lower(${t.name})`),
    uniqueIndex('stakes_code_unique').on(sql`lower(${t.code})`)
  ]
)

// Barrio: unidad local dentro de una Estaca (~56 en total). Reemplaza al enum `jas_barrio` del sistema anterior.
export const wards = pgTable(
  'wards',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    stakeId: uuid('stake_id')
      .notNull()
      .references(() => stakes.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [uniqueIndex('wards_stake_name_unique').on(t.stakeId, sql`lower(${t.name})`)]
)

// ─── Catálogos editables por el negocio (sin migración para agregar un valor) ─────────────────────

export const catalogKind = pgEnum('catalog_kind', [
  'volunteer_area',
  'supplier_category',
  'finance_category',
  'activity_type',
  'meeting_type',
  'subcommittee',
  'bank'
])

export const catalogItems = pgTable(
  'catalog_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    kind: catalogKind('kind').notNull(),
    label: text('label').notNull(),
    sortOrder: integer('sort_order').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true)
  },
  (t) => [uniqueIndex('catalog_items_kind_label_unique').on(t.kind, sql`lower(${t.label})`)]
)

// ─── Cuentas de acceso ─────────────────────────────────────────────────────────────────────────────

export const userRole = pgEnum('user_role', USER_ROLES)

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    email: text('email').notNull(),
    displayName: text('display_name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: userRole('role').notNull().default('voluntario'),
    // Alcance: NULL = todas las Estacas (solo roles de Centro). Con valor = limitado a esa Estaca.
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'restrict' }),
    // Persona del padrón a la que corresponde la cuenta (opcional).
    personId: uuid('person_id').references((): AnyPgColumn => people.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(false),
    failedLoginAttempts: integer('failed_login_attempts').notNull().default(0),
    lockedUntil: timestamp('locked_until', { withTimezone: true }),
    lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('users_email_unique').on(sql`lower(${t.email})`),
    index('users_stake_idx').on(t.stakeId),
    index('users_person_idx').on(t.personId)
  ]
)

// Sesiones en servidor: revocables. Solo se guarda el HMAC del token.
export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('sessions_user_idx').on(t.userId)]
)

// ─── Padrón unificado de personas ──────────────────────────────────────────────────────────────────

// UNA fila por persona real. Participante, voluntario y líder son *perfiles* de la misma persona
// (antes eran 4 tablas con el DNI duplicado y sin relación).
export const documentType = pgEnum('document_type', ['DNI', 'CE', 'PASAPORTE'])

export const people = pgTable(
  'people',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    fullName: text('full_name').notNull(),
    // Documento: solo lo tienen los miembros de la Presidencia (decisión del Centro JAS, 30-oct-2026).
    // Cifrado en reposo (AES-256-GCM) + índice ciego HMAC para garantizar unicidad. Las tres columnas
    // van juntas: o están todas o ninguna (`people_document_all_or_none`).
    documentType: documentType('document_type'),
    documentNumberEncrypted: text('document_number_encrypted'),
    documentNumberHash: text('document_number_hash').unique(),
    phone: text('phone'),
    email: text('email'),
    birthDate: date('birth_date'),
    // Clave del objeto en almacenamiento privado (NO una URL pública).
    photoKey: text('photo_key'),
    emergencyContactName: text('emergency_contact_name'),
    emergencyContactPhone: text('emergency_contact_phone'),
    stakeId: uuid('stake_id')
      .notNull()
      .references(() => stakes.id, { onDelete: 'restrict' }),
    wardId: uuid('ward_id').references(() => wards.id, { onDelete: 'set null' }),
    // Cuenta bancaria para depósitos (solo la Presidencia). Cifrada en reposo (AES-256-GCM); los últimos 4
    // dígitos se guardan aparte solo para mostrar una máscara. Banco y cuenta van juntos: `people_bank_all_or_none`.
    bankId: uuid('bank_id').references(() => catalogItems.id),
    bankAccountSealed: text('bank_account_sealed'),
    bankAccountLast4: text('bank_account_last4'),
    notes: text('notes'),
    isActive: boolean('is_active').notNull().default(true),
    // Derecho de cancelación (ARCO): la fila se conserva anonimizada para no romper historiales.
    anonymizedAt: timestamp('anonymized_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('people_stake_idx').on(t.stakeId),
    index('people_ward_idx').on(t.wardId),
    index('people_name_idx').on(sql`lower(${t.fullName})`),
    check('people_document_all_or_none', sql`(${t.documentType} is null) = (${t.documentNumberEncrypted} is null)
      and (${t.documentType} is null) = (${t.documentNumberHash} is null)`),
    check('people_bank_all_or_none', sql`(${t.bankId} is null) = (${t.bankAccountSealed} is null)
      and (${t.bankId} is null) = (${t.bankAccountLast4} is null)`)
  ]
)

// Perfil "participante JAS" de una persona (0..1 por persona). El conteo de asistencias NO se guarda: se calcula.
export const participantProfiles = pgTable('participant_profiles', {
  personId: uuid('person_id')
    .primaryKey()
    .references(() => people.id, { onDelete: 'cascade' }),
  // Único estado que maneja el Centro JAS: miembro de la Iglesia o no.
  isMember: boolean('is_member').notNull().default(true),
  talents: text('talents').array()
})

export const volunteerStatus = pgEnum('volunteer_status', ['Activo', 'Inactivo'])

// Perfil "voluntario" de una persona (0..1 por persona). Las horas totales se calculan, no se guardan.
export const volunteerProfiles = pgTable(
  'volunteer_profiles',
  {
  personId: uuid('person_id')
    .primaryKey()
    .references(() => people.id, { onDelete: 'cascade' }),
  areaId: uuid('area_id').references(() => catalogItems.id),
  // Estado marcado a mano; el estado real también considera 60 días sin actividad (ver volunteer-activity.ts).
  status: volunteerStatus('status').notNull().default('Activo'),
  skills: text('skills').array(),
  // Días de la semana en que puede ayudar: lunes a domingo.
  availableDays: text('available_days').array(),
  joinedOn: date('joined_on'),
  // Última vez que alguien pasó a Activo a mano: reinicia el plazo de inactividad.
  reactivatedOn: date('reactivated_on')
  },
  (t) => [index('volunteer_profiles_area_idx').on(t.areaId)]
)

// ─── Liderazgo ─────────────────────────────────────────────────────────────────────────────────────

export const positionScope = pgEnum('position_scope', ['centro', 'estaca', 'barrio'])
export const leadershipPositions = pgTable('leadership_positions', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull().unique(),
  scope: positionScope('scope').notNull(),
  isExclusive: boolean('is_exclusive').notNull().default(false),
  // Subcomité al que pertenece el cargo (catálogo `subcommittee`); solo aplica a cargos de Centro. NULL = general.
  subcommitteeId: uuid('subcommittee_id').references(() => catalogItems.id),
  isActive: boolean('is_active').notNull().default(true)
})

// Historial de cargos: una persona puede tener varios a lo largo del tiempo.
export const leaderAssignments = pgTable(
  'leader_assignments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    positionId: uuid('position_id')
      .notNull()
      .references(() => leadershipPositions.id),
    stakeId: uuid('stake_id').references(() => stakes.id),
    wardId: uuid('ward_id').references(() => wards.id),
    // Subcomité de la Presidencia (catálogo `subcommittee`); solo aplica a cargos de Centro.
    subcommitteeId: uuid('subcommittee_id').references(() => catalogItems.id),
    startsOn: date('starts_on'),
    endsOn: date('ends_on'),
    isActive: boolean('is_active').notNull().default(true)
  },
  (t) => [
    index('leader_assignments_person_idx').on(t.personId),
    index('leader_assignments_position_idx').on(t.positionId),
    index('leader_assignments_stake_idx').on(t.stakeId),
    index('leader_assignments_ward_idx').on(t.wardId)
  ]
)
