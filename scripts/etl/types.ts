export const SOURCE_TABLES = [
  'jas_participants', 'volunteers', 'stake_leaders', 'activities', 'attendance',
  'finances', 'suppliers', 'supplier_pricing_items', 'weekly_meetings',
  'meeting_agreements', 'tasks'
] as const

export type Row = Record<string, unknown>
export type SourceTable = typeof SOURCE_TABLES[number]
export type Source = Record<SourceTable, Row[]>
export interface Rejection {
  tabla: string
  legacy_id: string
  motivo: string
  rol?: string
  barrio?: string
}
export interface Counts { leidas: number; creadas: number; fusionadas: number; rechazadas: number }
export interface Report {
  dry_run: boolean
  tablas: Record<string, Counts>
  rechazos: Rejection[]
}
export interface Operation { table: string; values: Row }

export function plain(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

export function date(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  const text = plain(value)
  return text && /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : null
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function choice(value: unknown, allowed: readonly string[]): string | null {
  const text = plain(value)
  return text && allowed.includes(text) ? text : null
}

export function money(value: unknown, positive = false): string | null {
  const text = String(value ?? '')
  if (!/^-?\d+(\.\d{1,2})?$/.test(text)) return null
  const amount = Number(text)
  return Number.isFinite(amount) && (positive ? amount > 0 : amount >= 0) ? text : null
}
