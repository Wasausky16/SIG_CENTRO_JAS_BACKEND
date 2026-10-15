import { type Column, type SQL, sql } from 'drizzle-orm'

const CON_ACENTO = 'áéíóúüñÁÉÍÓÚÜÑ'
const SIN_ACENTO = 'aeiouunAEIOUUN'
const COMODINES_LIKE = /[\\%_]/g

/** Minúsculas y sin acentos: "Zúñiga" y "zuniga" se buscan igual. */
export function normalizarBusqueda(texto: string): string {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

/**
 * Condición "la columna contiene el texto" sin distinguir mayúsculas ni acentos.
 * Los comodines de LIKE escritos por el usuario (% y _) se tratan como texto literal.
 */
export function contieneTexto(columna: Column, texto: string): SQL {
  const literal = normalizarBusqueda(texto).replace(COMODINES_LIKE, (c) => `\\${c}`)
  return sql`lower(translate(${columna}, ${CON_ACENTO}, ${SIN_ACENTO})) like ${`%${literal}%`}`
}
