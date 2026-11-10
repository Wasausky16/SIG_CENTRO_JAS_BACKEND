// Carga la estructura del Centro JAS Arequipa: las 7 Estacas con sus barrios (scripts/estructura/estacas.ts)
// y los catálogos iniciales. Idempotente: no pisa lo que el negocio ya editó.
import 'dotenv/config'
import { Logger } from '@nestjs/common'
import { and, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { loadEnv } from '../src/config/env'
import { catalogItems, stakes, wards } from '../src/database/schema'
import type { TipoCatalogo } from '../src/modules/catalogos/domain/catalogo'
import { ESTACAS } from './estructura/estacas'

const logger = new Logger('SeedEstructura')
// Valores de los enums del sistema anterior (fuente: server/db/schema.ts del frontend). Editables luego por el negocio.
const CATALOGO_VALORES: Record<TipoCatalogo, string[]> = {
  // El Centro JAS solo trabaja con dos áreas de voluntariado (NOTAS GENERALES, 30-oct-2026).
  volunteer_area: ['Logística', 'Comunicaciones'],
  supplier_category: [
    'Sonido e Iluminación', 'Catering y Refrigerios', 'Transporte', 'Alquiler de Local / Canchas',
    'Impresión y Merchandising', 'Materiales y Útiles', 'Fotografía y Video', 'Música y Animación', 'Otro'
  ],
  finance_category: [
    'Donación', 'Subvención', 'Evento Benéfico', 'Venta/Cuota', 'Materiales', 'Transporte',
    'Alimentación', 'Equipos', 'Servicios', 'Otros'
  ],
  activity_type: ['Taller', 'Jornada', 'Campaña', 'Capacitación', 'Colecta', 'Reunión', 'Otro'],
  meeting_type: ['Consejo de Estaca', 'Comité de Actividades', 'Presidencia JAS', 'Evaluación General'],
  // Subcomités de la Presidencia y bancos para depósitos: editables por el administrador en Estructura.
  subcommittee: [
    'Presidencia Ejecutiva', 'Actividades y Logística', 'Finanzas y Presupuestos',
    'Comunicaciones y Difusión', 'Espiritual e Instituto', 'Servicio y Bienestar'
  ],
  bank: [
    'BCP (Banco de Crédito)', 'BBVA', 'Interbank', 'Banco de la Nación', 'Scotiabank', 'BanBif',
    'Pichincha', 'Yape / Plin', 'Otro'
  ]
}
const CATALOGO_INICIAL: { tipo: TipoCatalogo; etiqueta: string }[] = (
  Object.entries(CATALOGO_VALORES) as [TipoCatalogo, string[]][]
).flatMap(([tipo, etiquetas]) => etiquetas.map((etiqueta) => ({ tipo, etiqueta })))

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  if (dryRun) {
    logger.log(`Vista previa: ${ESTACAS.length} Estacas, ${ESTACAS.reduce((n, e) => n + e.barrios.length, 0)} barrios y ${CATALOGO_INICIAL.length} catálogos. Sin escrituras.`)
    return
  }
  const env = loadEnv()
  const client = postgres(env.DATABASE_URL, { max: 1 })
  try {
    const db = drizzle(client)
    for (const estaca of ESTACAS) {
      await db.insert(stakes).values({ code: estaca.codigo, name: estaca.nombre }).onConflictDoNothing()
      const [fila] = await db.select().from(stakes)
        .where(sql`lower(${stakes.code}) = lower(${estaca.codigo})`).limit(1)
      if (!fila || fila.name.toLowerCase() !== estaca.nombre.toLowerCase()) {
        throw new Error(`Conflicto de Estaca ${estaca.codigo}: código o nombre asociado a otro registro`)
      }
      for (const nombre of estaca.barrios) {
        await db.insert(wards).values({ stakeId: fila.id, name: nombre }).onConflictDoNothing()
        const [barrio] = await db.select({ id: wards.id }).from(wards)
          .where(and(eq(wards.stakeId, fila.id), sql`lower(${wards.name}) = lower(${nombre})`)).limit(1)
        if (!barrio) throw new Error(`No se pudo verificar el barrio ${nombre}`)
      }
    }
    for (const item of CATALOGO_INICIAL) {
      await db.insert(catalogItems).values({ kind: item.tipo, label: item.etiqueta }).onConflictDoNothing()
      const [fila] = await db.select({ id: catalogItems.id }).from(catalogItems)
        .where(and(eq(catalogItems.kind, item.tipo), sql`lower(${catalogItems.label}) = lower(${item.etiqueta})`))
        .limit(1)
      if (!fila) throw new Error(`No se pudo verificar el catálogo ${item.tipo}`)
    }
    logger.log('Estructura cargada y verificada correctamente')
  } finally { await client.end() }
}

main().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
