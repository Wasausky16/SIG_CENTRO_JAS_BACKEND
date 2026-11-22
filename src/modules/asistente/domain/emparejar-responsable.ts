import type { Integrante } from './asistente'

// Tratamientos y partículas que no identifican a nadie ("Hermana Ana", "Pres. Olivera", "de la").
const IGNORADAS = new Set([
  'hermano', 'hermana', 'hno', 'hna', 'hnos', 'presidente', 'presidenta', 'pres', 'vicepresidente',
  'vicepresidenta', 'vice', 'sr', 'sra', 'srta', 'don', 'dona', 'lider', 'coordinador', 'coordinadora',
  'de', 'del', 'la', 'las', 'los', 'y', 'e'
])

// Minúsculas, sin tildes ni signos: "María-José" y "maria jose" comparan igual.
export function tokensDeNombre(texto: string): string[] {
  return texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/).filter((token) => token && !IGNORADAS.has(token))
}

export interface ResultadoEmparejamiento {
  integrante: Integrante | null
  // Más de una coincidencia igual de buena: la persona debe elegir.
  candidatos: Integrante[]
}

const incluidos = (menor: Set<string>, mayor: Set<string>) => [...menor].every((token) => mayor.has(token))

/**
 * Busca a quién se refiere una mención ("Ana", "hermana Ana Condori") entre los integrantes.
 * Solo devuelve un integrante cuando la coincidencia es única; con empate devuelve candidatos y no adivina.
 */
export function emparejarResponsable(mencion: string | null, integrantes: Integrante[]): ResultadoEmparejamiento {
  const buscado = new Set(tokensDeNombre(mencion ?? ''))
  if (buscado.size === 0) return { integrante: null, candidatos: [] }

  const puntuados = integrantes.map((integrante) => {
    const propio = new Set(tokensDeNombre(integrante.nombre))
    if (propio.size === 0) return { integrante, puntos: 0 }
    const iguales = propio.size === buscado.size && incluidos(buscado, propio)
    if (iguales) return { integrante, puntos: 3 }
    // "Ana" dentro de "Ana Condori", o el nombre completo dentro de una mención más larga.
    if (incluidos(buscado, propio) || incluidos(propio, buscado)) return { integrante, puntos: 2 }
    return { integrante, puntos: 0 }
  }).filter((item) => item.puntos > 0)

  if (puntuados.length === 0) return { integrante: null, candidatos: [] }
  const mejor = Math.max(...puntuados.map((item) => item.puntos))
  const empatados = puntuados.filter((item) => item.puntos === mejor).map((item) => item.integrante)
  return empatados.length === 1 ? { integrante: empatados[0], candidatos: [] } : { integrante: null, candidatos: empatados }
}
