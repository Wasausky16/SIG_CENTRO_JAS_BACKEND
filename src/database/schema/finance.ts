import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  numeric,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uuid
} from 'drizzle-orm/pg-core'
import { activities } from './activities'
import { catalogItems, stakes, users } from './identity'

export const transactionType = pgEnum('transaction_type', ['Ingreso', 'Egreso'])
export const paymentMethod = pgEnum('payment_method', [
  'Transferencia Bancaria',
  'Billetera Digital',
  'Efectivo',
  'Tarjeta'
])

// Importes en soles con NUMERIC exacto (nunca float).
export const financialTransactions = pgTable(
  'financial_transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    type: transactionType('type').notNull(),
    categoryId: uuid('category_id').references(() => catalogItems.id),
    amount: numeric('amount', { precision: 12, scale: 2 }).notNull(),
    occurredOn: date('occurred_on').notNull(),
    description: text('description').notNull(),
    activityId: uuid('activity_id').references(() => activities.id, { onDelete: 'set null' }),
    stakeId: uuid('stake_id').references(() => stakes.id, { onDelete: 'restrict' }),
    paymentMethod: paymentMethod('payment_method').notNull(),
    receiptNumber: text('receipt_number'),
    recordedBy: uuid('recorded_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    check('financial_transactions_amount_positive', sql`${t.amount} > 0`),
    index('financial_transactions_activity_idx').on(t.activityId),
    index('financial_transactions_stake_idx').on(t.stakeId),
    index('financial_transactions_date_idx').on(t.occurredOn),
    index('financial_transactions_category_idx').on(t.categoryId)
  ]
)

export const suppliers = pgTable(
  'suppliers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    contactPerson: text('contact_person').notNull(),
    phone: text('phone').notNull(),
    email: text('email'),
    categoryId: uuid('category_id').references(() => catalogItems.id),
    address: text('address'),
    taxId: text('tax_id'),
    rating: smallint('rating').notNull().default(5),
    notes: text('notes'),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (t) => [
    check('suppliers_rating_range', sql`${t.rating} between 1 and 5`),
    index('suppliers_name_idx').on(t.name),
    index('suppliers_category_idx').on(t.categoryId)
  ]
)

export const supplierPricingItems = pgTable(
  'supplier_pricing_items',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    supplierId: uuid('supplier_id')
      .notNull()
      .references(() => suppliers.id, { onDelete: 'cascade' }),
    service: text('service').notNull(),
    price: numeric('price', { precision: 12, scale: 2 }).notNull(),
    unit: text('unit').notNull(),
    // Posición en la lista del proveedor: conserva el orden en que se guardaron las cotizaciones.
    position: smallint('position').notNull().default(0)
  },
  (t) => [
    check('supplier_pricing_items_price_non_negative', sql`${t.price} >= 0`),
    index('supplier_pricing_supplier_idx').on(t.supplierId)
  ]
)
