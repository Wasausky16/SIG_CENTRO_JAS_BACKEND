// Carga la estructura conocida y, si existe, las demás Estacas desde scripts/data/estacas.csv.
// CSV esperado: codigo,nombre,barrio (una fila por barrio; barrio puede estar vacío).
import 'dotenv/config'
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { Logger } from '@nestjs/common'
import { and, eq, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import { loadEnv } from '../src/config/env'
import { catalogItems, stakes, wards } from '../src/database/schema'
import type { TipoCatalogo } from '../src/modules/catalogos/domain/catalogo'

interface EstacaSeed { codigo: string; nombre: string; barrios: string[] }
const logger = new Logger('SeedEstructura')
const PAUCARPATA: EstacaSeed = {
  codigo: 'PAU', nombre: 'Paucarpata',
  barrios: ['Paucarpata', 'Ciudad Blanca', 'Miguel Grau', 'Israel',
    'Colonial', 'Manuel Prado', 'Campo Marte']
}
// Valores de los enums del sistema anterior (fuente: server/db/schema.ts del frontend). Editables luego por el negocio.
const CATALOGO_VALORES: Record<TipoCatalogo, string[]> = {
  volunteer_area: ['Educación', 'Salud', 'Medio Ambiente', 'Logística', 'Comunicaciones', 'Finanzas', 'Alianzas'],
  volunteer_role: ['Coordinador', 'Voluntario Regular', 'Nuevo Ingreso', 'Apoyo Técnico', 'Líder Comunitario'],
  supplier_category: [
    'Sonido e Iluminación', 'Catering y Refrigerios', 'Transporte', 'Alquiler de Local / Canchas',
    'Impresión y Merchandising', 'Materiales y Útiles', 'Fotografía y Video', 'Música y Animación', 'Otro'
  ],
  finance_category: [
    'Donación', 'Subvención', 'Evento Benéfico', 'Venta/Cuota', 'Materiales', 'Transporte',
    'Alimentación', 'Equipos', 'Servicios', 'Otros'
  ],
  activity_type: ['Taller', 'Jornada', 'Campaña', 'Capacitación', 'Colecta', 'Reunión', 'Otro'],
  meeting_type: ['Consejo de Estaca', 'Comité de Actividades', 'Presidencia JAS', 'Evaluación General']
}
const CATALOGO_INICIAL: { tipo: TipoCatalogo; etiqueta: string }[] = (
  Object.entries(CATALOGO_VALORES) as [TipoCatalogo, string[]][]
).flatMap(([tipo, etiquetas]) => etiquetas.map((etiqueta) => ({ tipo, etiqueta })))

function camposCsv(linea: string): string[] {
  const campos: string[] = []
  let actual = ''
  let comillas = false
  for (let i = 0; i < linea.length; i++) {
    const caracter = linea[i]
    if (caracter === '"') {
      if (comillas && linea[i + 1] === '"') { actual += '"'; i++ } else comillas = !comillas
    } else if (caracter === ',' && !comillas) {
      campos.push(actual.trim()); actual = ''
    } else actual += caracter
  }
  if (comillas) throw new Error('CSV inválido: comillas sin cerrar')
  campos.push(actual.trim())
  return campos
}

function leerCsv(ruta: string): EstacaSeed[] {
  if (!existsSync(ruta)) return []
  const lineas = readFileSync(ruta, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
    .map((linea) => linea.trim()).filter(Boolean)
  if (lineas.length === 0 || lineas[0].toLowerCase() !== 'codigo,nombre,barrio') {
    throw new Error('CSV inválido: encabezado requerido codigo,nombre,barrio')
  }
  const estacas = new Map<string, EstacaSeed>()
  for (const [indice, linea] of lineas.slice(1).entries()) {
    const campos = camposCsv(linea)
    if (campos.length !== 3) throw new Error(`CSV inválido en línea ${indice + 2}`)
    const [codigoCrudo, nombre, barrio] = campos
    const codigo = codigoCrudo.toUpperCase()
    if (!/^[A-Z0-9_-]{2,12}$/.test(codigo) || nombre.length < 2 || nombre.length > 80 ||
      barrio.length > 80 || (barrio.length > 0 && barrio.length < 2)) {
      throw new Error(`CSV inválido en línea ${indice + 2}`)
    }
    if (codigo === PAUCARPATA.codigo || nombre.toLowerCase() === PAUCARPATA.nombre.toLowerCase()) {
      throw new Error('Paucarpata ya está incluida en el seed base; no la repitas en el CSV')
    }
    const existente = estacas.get(codigo)
    if (existente && existente.nombre.toLowerCase() !== nombre.toLowerCase()) {
      throw new Error(`CSV inconsistente: código ${codigo} con nombres distintos`)
    }
    if (!existente) estacas.set(codigo, { codigo, nombre, barrios: [] })
    if (barrio) {
      const item = estacas.get(codigo)!
      if (!item.barrios.some((v) => v.toLowerCase() === barrio.toLowerCase())) item.barrios.push(barrio)
    }
  }
  const resultado = [...estacas.values()]
  if (resultado.length !== 6) throw new Error('El CSV debe contener exactamente las otras 6 Estacas')
  if (new Set(resultado.map((e) => e.nombre.toLowerCase())).size !== 6) {
    throw new Error('El CSV contiene nombres de Estaca duplicados')
  }
  return resultado
}

async function main() {
  const dryRun = process.argv.includes('--dry-run')
  const ruta = resolve('scripts/data/estacas.csv')
  const adicionales = leerCsv(ruta)
  const estacasSeed = [PAUCARPATA, ...adicionales]
  if (dryRun) {
    logger.log(`Vista previa: ${estacasSeed.length} Estacas, ${estacasSeed.reduce((n, e) => n + e.barrios.length, 0)} barrios y ${CATALOGO_INICIAL.length} catálogos. Sin escrituras.`)
    if (!existsSync(ruta)) logger.warn('No existe scripts/data/estacas.csv; solo se incluirá Paucarpata')
    return
  }
  const env = loadEnv()
  const client = postgres(env.DATABASE_URL, { max: 1 })
  try {
    const db = drizzle(client)
    for (const estaca of estacasSeed) {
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
