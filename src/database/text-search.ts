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

/**
 * Orden alfabético en español («Ñandú» entre «Nuñez» y «Olivo», «álamo» junto a «alamo»).
 * Se fija la collation ICU para no depender de la libc de la imagen de PostgreSQL: con musl (Alpine)
 * el orden por defecto es por bytes y manda las «Ñ» y las vocales con tilde al final.
 */
export function ordenAlfabetico(columna: Column): SQL {
  return sql`${columna} collate "es-x-icu"`
}
