import type { EstadoJasito } from './chat'
import { RESUMEN_SISTEMA, type SeccionGuia } from './guia-sistema'
import type { NivelRecordatorio, PorVerificar, Recordatorio, ResumenReunion } from './seguimiento'

// Contexto vivo del usuario para el chat: sus acuerdos abiertos y el cumplimiento reciente. Se arma con las mismas reglas
// del seguimiento (sin IA) y solo cuando la pregunta lo necesita, para no enviar datos de más ni gastar tokens.
export interface DatosSeguimiento {
  hoy: string
  recordatorios: Array<Recordatorio & { esMio: boolean }>
  // Reportados por su responsable que esperan la verificación de presidencia.
  porVerificar: Array<PorVerificar & { esMio: boolean }>
  resumenes: ResumenReunion[]
}

const PALABRAS_SEGUIMIENTO = ['acuerd', 'record', 'pendient', 'venc', 'plazo', 'cumpl', 'atras', 'seguimiento', 'mis tareas', 'que tengo',
  'que me toca', 'que debo', 'esta semana', 'resumen de la reunion', 'avance', 'urgente', 'hoy', 'verific', 'reportad', 'reportar']
const MAX_RECORDATORIOS_CONTEXTO = 12
const MAX_RESUMENES_CONTEXTO = 3
const MAX_TEXTO = 160

const normalizar = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
const corto = (texto: string) => (texto.length > MAX_TEXTO ? `${texto.slice(0, MAX_TEXTO - 1)}…` : texto)
const dias = (n: number) => (Math.abs(n) === 1 ? '1 día' : `${Math.abs(n)} días`)

/** ¿La pregunta trata de acuerdos, plazos o recordatorios? Decide si hace falta consultar los datos del usuario. */
export function pideSeguimiento(mensaje: string): boolean {
  const texto = normalizar(mensaje)
  return PALABRAS_SEGUIMIENTO.some((p) => texto.includes(p))
}

const ETIQUETA_NIVEL: Record<NivelRecordatorio, (r: Recordatorio) => string> = {
  vencido: (r) => `vencido hace ${dias(r.diasRestantes ?? 0)}`,
  vence_hoy: () => 'vence hoy',
  vence_pronto: (r) => `vence en ${dias(r.diasRestantes ?? 0)}`,
  pendiente: () => 'pendiente'
}

// Los míos primero: "¿qué tengo pendiente?" casi siempre habla de uno mismo.
const priorizar = (recordatorios: DatosSeguimiento['recordatorios']) =>
  [...recordatorios.filter((r) => r.esMio), ...recordatorios.filter((r) => !r.esMio)]

export function contarPorNivel(recordatorios: readonly Recordatorio[]) {
  const cuenta = (nivel: NivelRecordatorio) => recordatorios.filter((r) => r.nivel === nivel).length
  return { total: recordatorios.length, vencidos: cuenta('vencido'), vencenHoy: cuenta('vence_hoy'), vencenPronto: cuenta('vence_pronto') }
}

/** Texto con los datos para el modelo. Solo nombres, textos de acuerdos y fechas: nunca ids, correos ni documentos. */
export function construirContexto(datos: DatosSeguimiento): string {
  const c = contarPorNivel(datos.recordatorios)
  const mios = datos.recordatorios.filter((r) => r.esMio).length
  const lineas = [`Hoy es ${datos.hoy}.`,
    `Acuerdos abiertos: ${c.total} (vencidos: ${c.vencidos}, vencen hoy: ${c.vencenHoy}, vencen en 2 días o menos: ${c.vencenPronto}). Del usuario: ${mios}.`]
  const lista = priorizar(datos.recordatorios).slice(0, MAX_RECORDATORIOS_CONTEXTO)
  if (lista.length > 0) {
    lineas.push('Acuerdos abiertos, del más urgente al menos (los del usuario primero):')
    for (const r of lista) {
      lineas.push(`- ${r.esMio ? '[TUYO] ' : ''}«${corto(r.texto)}» — ${ETIQUETA_NIVEL[r.nivel](r)}; responsable: ${r.responsableNombre ?? 'sin asignar'}; ` +
        `plazo: ${r.plazo ?? 'sin plazo'}; estado: ${r.estado}; reunión: ${r.reunionTitulo}`)
    }
    if (c.total > lista.length) lineas.push(`(y ${c.total - lista.length} más)`)
  } else {
    lineas.push('No hay acuerdos abiertos.')
  }
  if (datos.porVerificar.length > 0) {
    lineas.push(`Reportados como hechos, a la espera de verificación de presidencia: ${datos.porVerificar.length}. Todavía NO cuentan como cumplidos.`)
    for (const p of datos.porVerificar.slice(0, MAX_RECORDATORIOS_CONTEXTO)) {
      lineas.push(`- ${p.esMio ? '[TUYO] ' : ''}«${corto(p.texto)}» — responsable: ${p.responsableNombre ?? 'sin asignar'}; reunión: ${p.reunionTitulo}`)
    }
  }
  const resumenes = datos.resumenes.slice(0, MAX_RESUMENES_CONTEXTO)
  if (resumenes.length > 0) {
    lineas.push('Cumplimiento de las últimas reuniones:')
    for (const r of resumenes) {
      lineas.push(`- ${r.titulo} (${r.fecha}): ${r.total} acuerdos; verificados ${r.cumplidos} de ${r.evaluables} evaluables (${r.porcentajeCumplido} %), por verificar ${r.porVerificar}, en progreso ${r.enProgreso}, pendientes ${r.pendientes}, ` +
        `vencidos ${r.vencidos}`)
    }
  }
  return lineas.join('\n')
}

export interface RespuestaBasica { respuesta: string; estado: EstadoJasito; sugerencias: string[] }

const SUGERENCIAS_INICIALES = ['¿Qué tengo pendiente esta semana?', '¿Cómo analizo las notas de una reunión?', '¿Qué hace cada módulo?']

/**
 * Respuesta sin IA: se usa cuando el asistente no está disponible o el usuario agotó su cuota de chat. Jasito sigue siendo
 * útil con lo que el sistema ya sabe calcular (seguimiento) y con la guía; no inventa nada.
 */
export function responderSinIA(secciones: readonly SeccionGuia[], seguimiento: DatosSeguimiento | null): RespuestaBasica {
  if (seguimiento) {
    const c = contarPorNivel(seguimiento.recordatorios)
    if (c.total === 0) {
      return { respuesta: 'No hay acuerdos abiertos por ahora. ¡Todo al día! 🎉', estado: 'logro', sugerencias: ['¿Cómo analizo las notas de una reunión?'] }
    }
    const urgentes = c.vencidos + c.vencenHoy
    const partes = [`Hay ${c.total} acuerdo(s) abiertos: ${c.vencidos} vencido(s), ${c.vencenHoy} que vence(n) hoy y ${c.vencenPronto} que vence(n) en 2 días o menos.`]
    const mios = priorizar(seguimiento.recordatorios).filter((r) => r.esMio).slice(0, 5)
    if (mios.length > 0) {
      partes.push('Tus acuerdos:', ...mios.map((r) => `• «${corto(r.texto)}» — ${ETIQUETA_NIVEL[r.nivel](r)}`))
    } else {
      partes.push('Ninguno de los acuerdos abiertos figura a tu nombre.')
    }
    partes.push('Ábrelos en Seguimiento para ver el detalle completo.')
    return { respuesta: partes.join('\n'), estado: urgentes > 0 ? 'recordatorio' : 'analizando', sugerencias: ['¿Cuáles ya vencieron?'] }
  }
  if (secciones.length > 0) {
    const [principal] = secciones
    return { respuesta: `${principal.titulo}: ${principal.texto}`, estado: 'sugiriendo', sugerencias: [] }
  }
  return { respuesta: `¡Hola! Soy Jasito. ${RESUMEN_SISTEMA}\nPuedo resumir tus acuerdos pendientes y explicarte cómo usar cada pantalla.`,
    estado: 'consultando', sugerencias: SUGERENCIAS_INICIALES }
}
