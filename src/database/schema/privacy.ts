import { sql } from 'drizzle-orm'
import { customType, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import { people, stakes, users } from './identity'

const bytea = customType<{ data: Buffer }>({ dataType: () => 'bytea' })

// ─── Protección de datos personales (Ley 29733, dentro del marco OWASP) ───────────────────────────

// Consentimiento informado por finalidad y por persona.
export const consents = pgTable(
  'consents',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    purpose: text('purpose').notNull(),
    policyVersion: text('policy_version').notNull(),
    channel: text('channel').notNull().default('no_registrado'),
    grantedAt: timestamp('granted_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    // Evidencia del consentimiento (p. ej. clave de un documento firmado en almacenamiento privado).
    evidenceKey: text('evidence_key'),
    collectedBy: uuid('collected_by').references(() => users.id, { onDelete: 'set null' })
  },
  (t) => [index('consents_person_idx').on(t.personId)]
)

export const arcoRequestType = pgEnum('arco_request_type', ['Acceso', 'Rectificación', 'Cancelación', 'Oposición'])
export const arcoRequestStatus = pgEnum('arco_request_status', ['Recibida', 'En Proceso', 'Atendida', 'Rechazada'])

// Solicitudes de derechos ARCO, con fecha límite de atención y responsable.
export const dataSubjectRequests = pgTable(
  'data_subject_requests',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    personId: uuid('person_id')
      .notNull()
      .references(() => people.id, { onDelete: 'cascade' }),
    type: arcoRequestType('type').notNull(),
    status: arcoRequestStatus('status').notNull().default('Recibida'),
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    dueAt: timestamp('due_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    handledBy: uuid('handled_by').references(() => users.id, { onDelete: 'set null' }),
    resolution: text('resolution')
  },
  (t) => [index('data_subject_requests_person_idx').on(t.personId), index('data_subject_requests_status_idx').on(t.status)]
)

// ─── Integraciones a nivel organización (antes: una conexión por usuario) ─────────────────────────

export const integrationConnections = pgTable(
  'integration_connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    provider: text('provider').notNull(),
    // NULL = conexión del Centro; con valor = de una Estaca.
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'cascade' }),
    // Secreto cifrado en reposo (AES-256-GCM con APP_ENCRYPTION_KEY).
    encryptedSecret: text('encrypted_secret'),
    config: jsonb('config'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    uniqueIndex('integration_connections_provider_scope_unique').on(
      t.provider,
      sql`coalesce(${t.stakeId}::text, '*')`
    )
  ]
)

// Registro de acciones sin datos personales en metadata.
export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity').notNull(),
    entityId: text('entity_id'),
    metadata: jsonb('metadata').notNull().default({}),
    ip: text('ip'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    index('audit_log_actor_idx').on(t.actorUserId),
    index('audit_log_entity_idx').on(t.entity, t.entityId),
    index('audit_log_created_at_idx').on(t.createdAt)
  ]
)

// Archivos privados (fotos y documentos de asistencia) cuando el despliegue no tiene disco persistente.
// La clave es la misma UUID+extensión que usaría el disco; el contenido nunca se sirve sin autorización.
export const archivosPrivados = pgTable('archivos_privados', {
  clave: text('clave').primaryKey(),
  datos: bytea('datos').notNull(),
  creadoEn: timestamp('creado_en', { withTimezone: true }).notNull().defaultNow()
})
