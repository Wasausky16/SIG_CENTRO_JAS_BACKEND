import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, sep } from 'node:path'
import postgres from 'postgres'
import { loadEnv } from '../../src/config/env'
import { SOURCE_TABLES, type Report, type Row, type Source } from './types'

export interface Options { source: string; dryRun: boolean; report?: string; documentMap?: string }

export function options(args: string[]): Options {
  const out: Partial<Options> = { dryRun: false }
  for (let i = 0; i < args.length; i++) {
    const key = args[i]
    if (key === '--dry-run') { out.dryRun = true; continue }
    if (!['--source', '--report', '--document-map'].includes(key) || !args[i + 1]) {
      throw new Error('Uso: --source <DATABASE_URL> [--dry-run] [--report ruta.json] [--document-map ruta.csv]')
    }
    if (key === '--source') out.source = args[++i]
    else if (key === '--report') out.report = args[++i]
    else out.documentMap = args[++i]
  }
  if (!out.source || !/^postgres(ql)?:\/\//.test(out.source)) throw new Error('Falta --source con URL PostgreSQL')
  return out as Options
}

export function documentMap(path?: string): Map<string, string> {
  const result = new Map<string, string>()
  if (!path) return result
  const absolute = resolve(path)
  const local = resolve('scripts/etl/local')
  if (!absolute.toLowerCase().startsWith(`${local.toLowerCase()}${sep}`)) {
    throw new Error('El mapa de documentos debe estar en scripts/etl/local/')
  }
  const lines = readFileSync(absolute, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean)
  if (lines.shift()?.trim() !== 'legacy_id,documento') throw new Error('Encabezado CSV inválido')
  for (const [index, line] of lines.entries()) {
    const fields = line.split(',').map((value) => value.trim())
    if (fields.length !== 2 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(fields[0]) || result.has(fields[0])) {
      throw new Error(`Mapa CSV inválido en línea ${index + 2}`)
    }
    result.set(fields[0], fields[1])
  }
  return result
}

export async function readSource(url: string): Promise<Source> {
  const client = postgres(url, { max: 1 })
  try {
    const source = {} as Source
    for (const table of SOURCE_TABLES) source[table] = await client`select * from ${client(table)}` as Row[]
    return source
  } finally { await client.end() }
}

export async function readDestination(): Promise<{ client: ReturnType<typeof postgres>; rows: Record<string, Row[]> }> {
  const env = loadEnv()
  const client = postgres(env.DATABASE_URL, { max: 1 })
  const tables = [
    'stakes', 'wards', 'catalog_items', 'leadership_positions', 'people',
    'participant_profiles', 'volunteer_profiles', 'leader_assignments',
    'activities', 'activity_assignments', 'activity_checklist_items', 'attendance',
    'financial_transactions', 'suppliers', 'supplier_pricing_items', 'meetings',
    'meeting_attendees', 'agreements', 'tasks'
  ]
  try {
    const rows: Record<string, Row[]> = {}
    for (const table of tables) {
      rows[table] = table === 'people'
        ? await client`select id, document_number_hash from people` as Row[]
        : await client`select * from ${client(table)}` as Row[]
    }
    return { client, rows }
  } catch (error) { await client.end(); throw error }
}

export function writeReport(path: string | undefined, report: Report): void {
  if (path) writeFileSync(resolve(path), `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx', mode: 0o600 })
}
