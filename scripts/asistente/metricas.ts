import { tokensDeNombre } from '../../src/modules/asistente/domain/emparejar-responsable'

// Métricas para evaluar al asistente contra acuerdos conocidos. Son funciones puras: se prueban sin red ni gasto.

export interface AcuerdoEsperado { texto: string; responsable: string | null; plazo: string | null }
export interface AcuerdoPredicho extends AcuerdoEsperado { requiereRevision: boolean }

export interface CasoEvaluacion {
  id: string
  descripcion: string
  fechaReunion: string
  proximaReunion: string
  integrantes: string[]
  minuta: string
  esperado: AcuerdoEsperado[]
}

export interface ResultadoCaso {
  esperados: number
  predichos: number
  coincidentes: number
  responsableCorrecto: number
  plazoCorrecto: number
  // Acuerdo de punta a punta correcto: se encontró, con el responsable y el plazo esperados.
  completos: number
  inventados: number
  requierenRevision: number
}

const PALABRAS_VACIAS = new Set(['de', 'del', 'la', 'las', 'el', 'los', 'un', 'una', 'y', 'a', 'en', 'para', 'por', 'con', 'que', 'se', 'al'])

function palabras(texto: string): Set<string> {
  return new Set(texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/).filter((p) => p.length > 2 && !PALABRAS_VACIAS.has(p)))
}

/** Similitud de Jaccard entre las palabras de dos textos (0 a 1). */
export function similitud(a: string, b: string): number {
  const pa = palabras(a)
  const pb = palabras(b)
  if (pa.size === 0 || pb.size === 0) return 0
  const comunes = [...pa].filter((p) => pb.has(p)).length
  return comunes / (pa.size + pb.size - comunes)
}

const mismoNombre = (a: string | null, b: string | null) => {
  if (a === null || b === null) return a === b
  const ta = tokensDeNombre(a)
  const tb = tokensDeNombre(b)
  return ta.length === tb.length && ta.every((t) => tb.includes(t))
}

export interface OpcionesEvaluacion {
  // Similitud mínima de texto para considerar que dos acuerdos son el mismo.
  umbral?: number
  // Segunda pasada: si quedó un único acuerdo sin pareja de cada lado y tienen el mismo responsable, se emparejan
  // aunque el texto use otras palabras ("Imprimir" / "Encargarse de la impresión"). Por defecto apagada (modo estricto).
  porResponsable?: boolean
}

/**
 * Empareja cada acuerdo predicho con el esperado más parecido (cada uno se usa una sola vez) y cuenta aciertos.
 * Un predicho sin pareja es un acuerdo inventado; un esperado sin pareja es un acuerdo que se escapó.
 */
export function evaluarCaso(esperado: AcuerdoEsperado[], predicho: AcuerdoPredicho[], opciones: OpcionesEvaluacion = {}): ResultadoCaso {
  const { umbral = 0.4, porResponsable = false } = opciones
  const usadosE = new Set<number>()
  const usadosP = new Set<number>()
  let responsableCorrecto = 0
  let plazoCorrecto = 0
  let completos = 0
  const emparejar = (i: number, j: number) => {
    usadosE.add(i)
    usadosP.add(j)
    const okResponsable = mismoNombre(esperado[i].responsable, predicho[j].responsable)
    const okPlazo = esperado[i].plazo === predicho[j].plazo
    if (okResponsable) responsableCorrecto += 1
    if (okPlazo) plazoCorrecto += 1
    if (okResponsable && okPlazo) completos += 1
  }

  const pares = esperado.flatMap((e, i) => predicho.map((p, j) => ({ i, j, puntaje: similitud(e.texto, p.texto) })))
    .filter(par => par.puntaje >= umbral).sort((x, y) => y.puntaje - x.puntaje)
  for (const { i, j } of pares) {
    if (!usadosE.has(i) && !usadosP.has(j)) emparejar(i, j)
  }

  if (porResponsable) {
    for (const [i, e] of esperado.entries()) {
      if (usadosE.has(i) || e.responsable === null) continue
      const mismos = (otro: string | null) => otro !== null && mismoNombre(otro, e.responsable)
      const libresE = esperado.flatMap((x, k) => (!usadosE.has(k) && mismos(x.responsable) ? [k] : []))
      const libresP = predicho.flatMap((p, j) => (!usadosP.has(j) && mismos(p.responsable) ? [j] : []))
      if (libresE.length === 1 && libresP.length === 1) emparejar(libresE[0], libresP[0])
    }
  }
  return { esperados: esperado.length, predichos: predicho.length, coincidentes: usadosE.size, responsableCorrecto,
    plazoCorrecto, completos, inventados: predicho.length - usadosP.size,
    requierenRevision: predicho.filter(p => p.requiereRevision).length }
}

const razon = (parte: number, total: number): number | null => (total === 0 ? null : parte / total)

export interface Agregado {
  casos: number
  esperados: number
  predichos: number
  // Qué fracción de lo que dijo el asistente era un acuerdo real.
  precision: number | null
  // Qué fracción de los acuerdos reales encontró.
  cobertura: number | null
  f1: number | null
  precisionResponsable: number | null
  precisionPlazo: number | null
  // Acuerdos correctos de punta a punta sobre los esperados: la medida más cercana a "lo que no habrá que corregir".
  completitud: number | null
  tasaInvencion: number | null
  tasaRevision: number | null
}

export function agregar(resultados: ResultadoCaso[]): Agregado {
  const suma = (campo: keyof ResultadoCaso) => resultados.reduce((total, r) => total + r[campo], 0)
  const precision = razon(suma('coincidentes'), suma('predichos'))
  const cobertura = razon(suma('coincidentes'), suma('esperados'))
  const f1 = precision !== null && cobertura !== null && precision + cobertura > 0
    ? (2 * precision * cobertura) / (precision + cobertura) : null
  return { casos: resultados.length, esperados: suma('esperados'), predichos: suma('predichos'), precision, cobertura, f1,
    precisionResponsable: razon(suma('responsableCorrecto'), suma('coincidentes')),
    precisionPlazo: razon(suma('plazoCorrecto'), suma('coincidentes')),
    completitud: razon(suma('completos'), suma('esperados')),
    tasaInvencion: razon(suma('inventados'), suma('predichos')),
    tasaRevision: razon(suma('requierenRevision'), suma('predichos')) }
}
