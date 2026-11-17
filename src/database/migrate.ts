import path from 'node:path'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

// Aplica las migraciones pendientes antes de arrancar la API (`pnpm run start:prod`).
// Usa solo dependencias de producción, así corre dentro de la imagen sin herramientas de desarrollo.
async function main() {
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('DATABASE_URL es obligatoria para migrar')
  const client = postgres(url, { max: 1, onnotice: () => undefined })
  try {
    await migrate(drizzle(client), { migrationsFolder: path.resolve('drizzle') })
    process.stdout.write('Migraciones aplicadas\n')
  } finally {
    await client.end()
  }
}

main().catch((error) => {
  process.stderr.write(`Error al migrar: ${error}\n`)
  process.exitCode = 1
})
