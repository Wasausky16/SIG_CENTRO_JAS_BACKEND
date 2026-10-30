import 'dotenv/config'
import { Logger } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { loadEnv } from '../src/config/env'
import { leadershipPositions } from '../src/database/schema'

export const CARGOS_INICIALES = [
  // La Presidencia del Centro JAS: una presidenta y vicepresidentes (los roles internos rotan y no se reflejan).
  { name: 'Presidenta del Centro JAS', scope: 'centro', isExclusive: true },
  { name: 'Vicepresidente del Centro JAS', scope: 'centro', isExclusive: false },
  { name: 'Presidente de Estaca JAS', scope: 'estaca', isExclusive: true },
  { name: '1er Consejero de Estaca', scope: 'estaca', isExclusive: true },
  { name: '2do Consejero de Estaca', scope: 'estaca', isExclusive: true },
  { name: 'Líder JAS de Barrio', scope: 'barrio', isExclusive: true },
  { name: 'Secretaria/o de Estaca', scope: 'estaca', isExclusive: true },
  { name: 'Comité de Actividades', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Instituto', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Deportes', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Servicio', scope: 'estaca', isExclusive: false }
] as const

async function main() {
  const logger = new Logger('SeedCargos')
  const client = postgres(loadEnv().DATABASE_URL, { max: 1 })
  try {
    const db = drizzle(client)
    for (const cargo of CARGOS_INICIALES) {
      await db.insert(leadershipPositions).values(cargo).onConflictDoNothing()
      const [fila] = await db.select().from(leadershipPositions)
        .where(eq(leadershipPositions.name, cargo.name)).limit(1)
      if (!fila || fila.scope !== cargo.scope ||
        fila.isExclusive !== cargo.isExclusive) throw new Error(`Conflicto en el catálogo: ${cargo.name}`)
    }
    logger.log(`${CARGOS_INICIALES.length} cargos cargados y verificados`)
  } finally { await client.end() }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    new Logger('SeedCargos').error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  })
}
