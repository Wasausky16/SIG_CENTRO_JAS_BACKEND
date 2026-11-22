import { index, integer, numeric, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { meetings } from './meetings'
import { users } from './identity'

// Qué hizo la ejecución: analizar las notas de una reunión o contestar un mensaje del chat (Jasito).
export const assistantRunKind = pgEnum('assistant_run_kind', ['minuta', 'chat'])
export const assistantRunStatus = pgEnum('assistant_run_status', ['ok', 'sin_propuestas', 'error'])

// Registro de cada uso de la IA (análisis de minuta o mensaje de chat): cuánto se usó y qué tan útil fue. NO guarda el texto de la
// minuta, los mensajes del chat ni los acuerdos propuestos (datos personales); solo cifras para controlar gasto y medir calidad.
export const assistantRuns = pgTable(
  'assistant_runs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    meetingId: uuid('meeting_id').references(() => meetings.id, { onDelete: 'set null' }),
    // Cada tipo tiene su propia cuota diaria; el tope mensual de gasto suma ambos.
    kind: assistantRunKind('kind').notNull().default('minuta'),
    model: text('model').notNull(),
    status: assistantRunStatus('status').notNull(),
    inputTokens: integer('input_tokens').notNull().default(0),
    outputTokens: integer('output_tokens').notNull().default(0),
    cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
    cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
    // Estimado con precios de lista; sirve para el tope mensual, no es la factura del proveedor.
    estimatedCostUsd: numeric('estimated_cost_usd', { precision: 10, scale: 6 }).notNull().default('0'),
    durationMs: integer('duration_ms').notNull().default(0),
    proposedCount: integer('proposed_count').notNull().default(0),
    // Revisión humana posterior: qué hizo la persona con las propuestas (base para medir la calidad real).
    acceptedCount: integer('accepted_count'),
    editedCount: integer('edited_count'),
    discardedCount: integer('discarded_count'),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [index('assistant_runs_user_created_idx').on(t.userId, t.createdAt), index('assistant_runs_created_idx').on(t.createdAt)]
)
