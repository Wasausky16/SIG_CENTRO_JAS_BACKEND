import { diasEntre, fechaEnLima } from './fechas'

// 'Reportado': el responsable dice que lo hizo y falta que presidencia lo verifique. 'Cumplido' ya está verificado.
export type EstadoAcuerdo = 'Pendiente' | 'En Progreso' | 'Reportado' | 'Cumplido' | 'Cancelado'
export type NivelRecordatorio = 'vencido' | 'vence_hoy' | 'vence_pronto' | 'pendiente'

// Un acuerdo con el contexto necesario para decidir si hay que recordarlo.
export interface AcuerdoSeguimiento {
  acuerdoId: string
  reunionId: string
  reunionTitulo: string
  reunionFecha: Date
  texto: string
  responsableId: string | null
  responsableNombre: string | null
  plazo: string | null
  estado: EstadoAcuerdo
  reportadoEn: Date | null
  notaReporte: string | null
}

// Un acuerdo que el responsable reportó como hecho y espera la verificación de presidencia.
export interface PorVerificar {
  acuerdoId: string
  reunionId: string
  reunionTitulo: string
  texto: string
  responsableId: string | null
  responsableNombre: string | null
  plazo: string | null
  reportadoEn: string | null
  nota: string | null
}

export interface Recordatorio {
  acuerdoId: string
  reunionId: string
  reunionTitulo: string
  texto: string
  responsableId: string | null
  responsableNombre: string | null
  plazo: string | null
  estado: EstadoAcuerdo
  nivel: NivelRecordatorio
  // Negativo si ya venció; nulo si el acuerdo no tiene plazo.
  diasRestantes: number | null
  // Texto listo para enviar por el canal que el Centro prefiera (hoy se muestra en el sistema).
  mensaje: string
}

export interface ResumenReunion {
  reunionId: string
  titulo: string
  fecha: string
  total: number
  // Cumplidos = verificados. Los reportados aún no cuentan: esperan la verificación.
  cumplidos: number
  porVerificar: number
  // Acuerdos que ya se pueden evaluar: no cancelados, y con plazo vencido o ya reportados o verificados.
  evaluables: number
  enProgreso: number
  pendientes: number
  cancelados: number
  vencidos: number
  // Acuerdos que ya tuvieron seguimiento (cualquier estado distinto de Pendiente) sobre el total.
  porcentajeAtendido: number
  // Verificados sobre evaluables. Un acuerdo sin plazo y sin reporte todavía no se evalúa.
  porcentajeCumplido: number
}

export const DIAS_PROXIMO = 2
export const MAX_REUNIONES_RESUMEN = 5
const ORDEN: Record<NivelRecordatorio, number> = { vencido: 0, vence_hoy: 1, vence_pronto: 2, pendiente: 3 }

const abierto = (estado: EstadoAcuerdo) => estado === 'Pendiente' || estado === 'En Progreso'
const evaluable = (a: AcuerdoSeguimiento, hoy: string) => a.estado !== 'Cancelado' &&
  (a.estado === 'Reportado' || a.estado === 'Cumplido' || (a.plazo !== null && diasEntre(hoy, a.plazo) < 0))
const dias = (n: number) => (Math.abs(n) === 1 ? '1 día' : `${Math.abs(n)} días`)
const corto = (texto: string) => (texto.length > 160 ? `${texto.slice(0, 157)}…` : texto)

function mensajeDe(a: AcuerdoSeguimiento, nivel: NivelRecordatorio, restantes: number | null): string {
  const saludo = `Hola ${a.responsableNombre?.trim().split(/\s+/)[0] ?? 'equipo'}`
  const acuerdo = `«${corto(a.texto)}»`
  if (nivel === 'vencido') {
    return `${saludo}: el acuerdo ${acuerdo} venció hace ${dias(restantes ?? 0)} (plazo ${a.plazo}). ` +
      '¿Cómo va? Actualiza su estado o avisa si necesitas apoyo.'
  }
  if (nivel === 'vence_hoy') return `${saludo}: el acuerdo ${acuerdo} vence hoy. Cuando lo termines, repórtalo como hecho y presidencia lo verificará.`
  if (nivel === 'vence_pronto') {
    return `${saludo}: el acuerdo ${acuerdo} vence en ${dias(restantes ?? 0)} (${a.plazo}). ¿Necesitas algo para llegar a tiempo?`
  }
  const plazo = a.plazo ? ` con plazo ${a.plazo}` : ''
  return `${saludo}: sigue pendiente el acuerdo ${acuerdo} de la reunión «${a.reunionTitulo}»${plazo}.`
}

/** Clasifica un acuerdo abierto según su plazo. Devuelve null si ya no requiere recordatorio. */
export function clasificar(a: AcuerdoSeguimiento, hoy: string): Recordatorio | null {
  if (!abierto(a.estado)) return null
  const restantes = a.plazo ? diasEntre(hoy, a.plazo) : null
  let nivel: NivelRecordatorio = 'pendiente'
  if (restantes !== null) {
    if (restantes < 0) nivel = 'vencido'
    else if (restantes === 0) nivel = 'vence_hoy'
    else if (restantes <= DIAS_PROXIMO) nivel = 'vence_pronto'
  }
  return { acuerdoId: a.acuerdoId, reunionId: a.reunionId, reunionTitulo: a.reunionTitulo, texto: a.texto,
    responsableId: a.responsableId, responsableNombre: a.responsableNombre, plazo: a.plazo, estado: a.estado,
    nivel, diasRestantes: restantes, mensaje: mensajeDe(a, nivel, restantes) }
}

const porcentaje = (parte: number, total: number) => (total === 0 ? 0 : Math.round((parte / total) * 100))

function resumir(grupo: AcuerdoSeguimiento[], hoy: string): ResumenReunion {
  const cuenta = (estado: EstadoAcuerdo) => grupo.filter((a) => a.estado === estado).length
  const cumplidos = cuenta('Cumplido')
  const porVerificar = cuenta('Reportado')
  const evaluables = grupo.filter((a) => evaluable(a, hoy)).length
  const enProgreso = cuenta('En Progreso')
  const pendientes = cuenta('Pendiente')
  const cancelados = cuenta('Cancelado')
  const vencidos = grupo.filter((a) => abierto(a.estado) && a.plazo !== null && diasEntre(hoy, a.plazo) < 0).length
  const base = grupo[0]
  return { reunionId: base.reunionId, titulo: base.reunionTitulo, fecha: fechaEnLima(base.reunionFecha),
    total: grupo.length, cumplidos, porVerificar, evaluables, enProgreso, pendientes, cancelados, vencidos,
    porcentajeAtendido: porcentaje(grupo.length - pendientes, grupo.length),
    porcentajeCumplido: porcentaje(cumplidos, evaluables) }
}

/**
 * Recordatorios (solo de acuerdos abiertos, del más urgente al menos) y resumen de cumplimiento por reunión.
 * Es una regla fija: no usa IA ni necesita un proceso programado, así que no depende de que el servidor esté despierto.
 */
export function construirSeguimiento(acuerdos: AcuerdoSeguimiento[], ahora: Date) {
  const hoy = fechaEnLima(ahora)
  const recordatorios = acuerdos.map((a) => clasificar(a, hoy)).filter((r): r is Recordatorio => r !== null)
    .sort((a, b) => ORDEN[a.nivel] - ORDEN[b.nivel] || (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999) ||
      a.acuerdoId.localeCompare(b.acuerdoId))

  const porVerificar: PorVerificar[] = acuerdos.filter((a) => a.estado === 'Reportado')
    .sort((a, b) => (a.reportadoEn?.getTime() ?? 0) - (b.reportadoEn?.getTime() ?? 0) || a.acuerdoId.localeCompare(b.acuerdoId))
    .map((a) => ({ acuerdoId: a.acuerdoId, reunionId: a.reunionId, reunionTitulo: a.reunionTitulo, texto: a.texto,
      responsableId: a.responsableId, responsableNombre: a.responsableNombre, plazo: a.plazo,
      reportadoEn: a.reportadoEn?.toISOString() ?? null, nota: a.notaReporte }))

  const porReunion = new Map<string, AcuerdoSeguimiento[]>()
  for (const a of acuerdos) porReunion.set(a.reunionId, [...(porReunion.get(a.reunionId) ?? []), a])
  const resumenes = [...porReunion.values()].map((grupo) => resumir(grupo, hoy))
    .sort((a, b) => b.fecha.localeCompare(a.fecha) || a.reunionId.localeCompare(b.reunionId))
    .slice(0, MAX_REUNIONES_RESUMEN)
  return { hoy, recordatorios, porVerificar, resumenes }
}
