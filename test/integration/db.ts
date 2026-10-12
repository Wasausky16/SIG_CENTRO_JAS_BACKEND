import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import * as schema from '../../src/database/schema'

export function crearBaseDePrueba() {
  const url = process.env.DATABASE_URL
  if (!url || new URL(url).pathname !== '/sig_jas_test') {
    throw new Error('Las pruebas de integración solo admiten sig_jas_test')
  }
  const client = postgres(url, { max: 2, onnotice: () => undefined })
  const db = drizzle(client, { schema })
  const limpiar = async () => {
    await client.unsafe('truncate table stakes, catalog_items, leadership_positions, users, activities, financial_transactions, people restart identity cascade')
  }
  return { db, limpiar, cerrar: () => client.end() }
}
