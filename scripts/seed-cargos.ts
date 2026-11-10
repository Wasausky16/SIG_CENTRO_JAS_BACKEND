import 'dotenv/config'
import { Logger } from '@nestjs/common'
import { and, eq, isNull } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { loadEnv } from '../src/config/env'
import { catalogItems, leadershipPositions } from '../src/database/schema'

// `subcomite` es la etiqueta del catálogo `subcommittee` (la carga scripts/seed-estructura.ts); si no existe se omite.
export const CARGOS_INICIALES: readonly {
  name: string; scope: 'centro' | 'estaca' | 'barrio'; isExclusive: boolean; subcomite?: string
}[] = [
  // La Presidencia del Centro JAS: una presidenta y vicepresidentes (los roles internos rotan y no se reflejan).
  { name: 'Presidenta del Centro JAS', scope: 'centro', isExclusive: true, subcomite: 'Presidencia Ejecutiva' },
  { name: 'Vicepresidente del Centro JAS', scope: 'centro', isExclusive: false, subcomite: 'Presidencia Ejecutiva' },
  { name: 'Secretaria / Secretario del Centro JAS', scope: 'centro', isExclusive: false, subcomite: 'Presidencia Ejecutiva' },
  { name: 'Coordinador(a) General de Actividades', scope: 'centro', isExclusive: false, subcomite: 'Actividades y Logística' },
  { name: 'Encargado(a) de Logística', scope: 'centro', isExclusive: false, subcomite: 'Actividades y Logística' },
  { name: 'Responsable de Comprobantes', scope: 'centro', isExclusive: false, subcomite: 'Actividades y Logística' },
  { name: 'Coordinador(a) de Finanzas', scope: 'centro', isExclusive: false, subcomite: 'Finanzas y Presupuestos' },
  { name: 'Tesorero(a)', scope: 'centro', isExclusive: false, subcomite: 'Finanzas y Presupuestos' },
  { name: 'Auditor(a)', scope: 'centro', isExclusive: false, subcomite: 'Finanzas y Presupuestos' },
  { name: 'Coordinador(a) de Comunicaciones', scope: 'centro', isExclusive: false, subcomite: 'Comunicaciones y Difusión' },
  { name: 'Diseñador(a) / Multimedia', scope: 'centro', isExclusive: false, subcomite: 'Comunicaciones y Difusión' },
  { name: 'Gestor(a) de Redes', scope: 'centro', isExclusive: false, subcomite: 'Comunicaciones y Difusión' },
  { name: 'Asesor(a) Espiritual', scope: 'centro', isExclusive: false, subcomite: 'Espiritual e Instituto' },
  { name: 'Coordinador(a) de Clases de Instituto', scope: 'centro', isExclusive: false, subcomite: 'Espiritual e Instituto' },
  { name: 'Coordinador(a) de Servicio', scope: 'centro', isExclusive: false, subcomite: 'Servicio y Bienestar' },
  { name: 'Especialista en Autosuficiencia', scope: 'centro', isExclusive: false, subcomite: 'Servicio y Bienestar' },
  { name: 'Presidente de Estaca JAS', scope: 'estaca', isExclusive: true },
  { name: '1er Consejero de Estaca', scope: 'estaca', isExclusive: true },
  { name: '2do Consejero de Estaca', scope: 'estaca', isExclusive: true },
  { name: 'Líder JAS de Barrio', scope: 'barrio', isExclusive: true },
  { name: 'Secretaria/o de Estaca', scope: 'estaca', isExclusive: true },
  { name: 'Comité de Actividades', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Instituto', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Deportes', scope: 'estaca', isExclusive: false },
  { name: 'Comité de Servicio', scope: 'estaca', isExclusive: false }
]

async function main() {
  const logger = new Logger('SeedCargos')
  const client = postgres(loadEnv().DATABASE_URL, { max: 1 })
  try {
    const db = drizzle(client)
    const subcomites = new Map((await db.select({ id: catalogItems.id, etiqueta: catalogItems.label }).from(catalogItems)
      .where(eq(catalogItems.kind, 'subcommittee'))).map((c) => [c.etiqueta, c.id]))
    for (const { subcomite, ...cargo } of CARGOS_INICIALES) {
      await db.insert(leadershipPositions).values(cargo).onConflictDoNothing()
      const subcomiteId = subcomite ? subcomites.get(subcomite) : undefined
      // No pisa lo que el negocio ya agrupó a mano: solo completa los cargos sin subcomité.
      if (subcomiteId) {
        await db.update(leadershipPositions).set({ subcommitteeId: subcomiteId })
          .where(and(eq(leadershipPositions.name, cargo.name), isNull(leadershipPositions.subcommitteeId)))
      }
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
