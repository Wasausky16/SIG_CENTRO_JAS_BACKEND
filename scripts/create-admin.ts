// Crea el primer administrador. Uso: npm run auth:create-admin -- --email correo@dominio.pe --name "Nombre Apellido"
// Imprime una contraseña temporal UNA sola vez; el usuario debe cambiarla en el primer ingreso.
import 'dotenv/config'
import { randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { users } from '../src/database/schema'
import { normalizeEmail } from '../src/modules/auth/domain/auth.domain'

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

async function main() {
  const email = arg('email')
  const name = arg('name')
  const databaseUrl = process.env.DATABASE_URL
  if (!email || !name) throw new Error('Uso: --email <correo> --name "<nombre>"')
  if (!databaseUrl) throw new Error('Falta DATABASE_URL en el entorno')

  const password = randomBytes(18).toString('base64url')
  const client = postgres(databaseUrl, { max: 1 })
  try {
    const db = drizzle(client)
    await db.insert(users).values({
      email: normalizeEmail(email),
      displayName: name,
      passwordHash: await hash(password, 12),
      role: 'admin',
      mustChangePassword: true
    })
    console.log(`Administrador creado: ${normalizeEmail(email)}`)
    console.log(`Contraseña temporal (se muestra solo ahora): ${password}`)
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
