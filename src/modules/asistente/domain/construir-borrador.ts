import { MAX_ACUERDOS_POR_MINUTA, MAX_TEXTO_ACUERDO, type BorradorAcuerdos, type Integrante,
  type PropuestaAcuerdo, type SalidaExtraccion } from './asistente'
import { emparejarResponsable, tokensDeNombre } from './emparejar-responsable'
import { diasEntre, esFechaValida } from './fechas'

// Un plazo razonable cae entre el día de la reunión y un año después; fuera de eso suele ser un error del modelo.
function validarPlazo(plazo: string | null, fechaReunion: string): { plazo: string | null; motivo?: string } {
  if (!plazo) return { plazo: null }
  if (!esFechaValida(plazo)) return { plazo: null, motivo: 'La fecha límite no es válida' }
  const dias = diasEntre(fechaReunion, plazo)
  if (dias < 0) return { plazo: null, motivo: 'La fecha límite es anterior a la reunión' }
  if (dias > 366) return { plazo: null, motivo: 'La fecha límite está a más de un año' }
  return { plazo }
}

const clave = (texto: string) => tokensDeNombre(texto).join(' ')

/**
 * Convierte lo que devolvió el modelo en un borrador seguro para mostrar: sin vacíos ni duplicados, con
 * responsables resueltos solo cuando la coincidencia es única y con plazos válidos. Nada se guarda aquí.
 */
export function construirBorrador(salida: SalidaExtraccion, integrantes: Integrante[], fechaReunion: string): BorradorAcuerdos {
  const advertencias: string[] = []
  const vistos = new Set<string>()
  const propuestas: PropuestaAcuerdo[] = []
  let omitidos = 0

  for (const crudo of salida.acuerdos) {
    const texto = crudo.texto.trim().slice(0, MAX_TEXTO_ACUERDO)
    if (!texto) continue
    const huella = clave(texto)
    if (vistos.has(huella)) continue
    vistos.add(huella)
    if (propuestas.length >= MAX_ACUERDOS_POR_MINUTA) { omitidos += 1; continue }

    const motivos: string[] = []
    const mencion = crudo.responsable?.trim() || null
    const { integrante, candidatos } = emparejarResponsable(mencion, integrantes)
    if (!integrante) {
      if (candidatos.length > 1) motivos.push('Hay más de una persona con ese nombre: elige a la responsable')
      else if (mencion) motivos.push('No encontré a esa persona entre los integrantes de la Presidencia')
      else motivos.push('No se indicó responsable')
    }
    const plazo = validarPlazo(crudo.plazo?.trim() || null, fechaReunion)
    if (plazo.motivo) motivos.push(plazo.motivo)

    propuestas.push({ texto, responsableId: integrante?.id ?? null, responsableMencionado: mencion,
      candidatos, plazo: plazo.plazo, requiereRevision: motivos.length > 0, motivosRevision: motivos })
  }

  if (omitidos > 0) advertencias.push(`Se omitieron ${omitidos} acuerdos por exceder el máximo de ${MAX_ACUERDOS_POR_MINUTA} por minuta`)
  if (propuestas.length === 0) advertencias.push('No se detectaron acuerdos en las notas')
  return { resumen: salida.resumen.trim(), acuerdos: propuestas, advertencias }
}
