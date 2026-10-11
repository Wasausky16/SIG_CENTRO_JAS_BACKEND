import { eq, isNull, or, type SQL, sql } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import type { StakeScope } from '../modules/auth/domain/auth.domain'

// Condición SQL de alcance por Estaca para usar en TODA consulta de datos por Estaca:
//   .where(and(stakeFilter(table.stakeId, scope), ...otrasCondiciones))
// - 'all'   → sin restricción (devuelve undefined: `and()` lo ignora)
// - 'stake' → solo su Estaca (y, con includeCenter, también los datos del Centro: stake_id NULL)
// - 'none'  → nada (falla cerrado)
export function stakeFilter(
  column: AnyPgColumn,
  scope: StakeScope,
  options: { includeCenter?: boolean } = {}
): SQL | undefined {
  if (scope.kind === 'all') return undefined
  if (scope.kind === 'none') return sql`false`
  const own = eq(column, scope.stakeId)
  return options.includeCenter ? or(own, isNull(column)) : own
}
