import { DomainError } from '../../../common/domain-error'
import type { UsoModelo } from './asistente'

// Gestos de Jasito (la mascota). El modelo propone uno; si dice algo desconocido se usa "consultando".
export const ESTADOS_JASITO = ['neutral', 'consultando', 'analizando', 'sugiriendo', 'recordatorio', 'completada', 'logro'] as const
export type EstadoJasito = (typeof ESTADOS_JASITO)[number]

export type RolTurno = 'usuario' | 'asistente'
export interface TurnoChat { rol: RolTurno; texto: string }
// Atajo de navegación: la ruta sale siempre de la guía del sistema, nunca del modelo.
export interface AccionChat { texto: string; ruta: string }

export const MAX_MENSAJE_CHAT = 600
export const MAX_TURNOS_HISTORIAL = 8
export const MAX_TEXTO_TURNO = 1200
export const MAX_SUGERENCIAS = 3
const MAX_RESPUESTA = 2000
const MAX_SUGERENCIA = 80

// Lo que devuelve el modelo, sin validar: el dominio lo normaliza antes de mostrarlo.
export interface SalidaChatCruda { respuesta: string; estado: string; sugerencias: string[] }
export interface SalidaChat { respuesta: string; estado: string; sugerencias: string[]; uso: UsoModelo }

export class MensajeInvalido extends DomainError {
  constructor(motivo: string) { super(motivo) }
}

/** Valida el mensaje del usuario: no vacío y dentro del máximo. */
export function validarMensaje(texto: string): string {
  const mensaje = texto.trim()
  if (mensaje.length === 0) throw new MensajeInvalido('Escribe tu pregunta')
  if (mensaje.length > MAX_MENSAJE_CHAT) throw new MensajeInvalido(`Tu mensaje supera el máximo de ${MAX_MENSAJE_CHAT} caracteres`)
  return mensaje
}

/**
 * Deja el historial listo para el modelo: recorta, quita vacíos, conserva los últimos turnos, empieza por el usuario
 * y alterna roles (turnos consecutivos del mismo rol se unen). El historial viene del navegador, así que se trata como dato.
 */
export function normalizarHistorial(historial: readonly TurnoChat[]): TurnoChat[] {
  const limpios = historial.map((t) => ({ rol: t.rol, texto: t.texto.trim().slice(0, MAX_TEXTO_TURNO) })).filter((t) => t.texto.length > 0)
    .slice(-MAX_TURNOS_HISTORIAL)
  const resultado: TurnoChat[] = []
  for (const turno of limpios) {
    const ultimo = resultado.at(-1)
    if (ultimo?.rol === turno.rol) ultimo.texto = `${ultimo.texto}\n${turno.texto}`
    else if (ultimo || turno.rol === 'usuario') resultado.push({ ...turno })
  }
  return resultado
}

/** Limpia lo que dijo el modelo: estado conocido, textos acotados y sugerencias únicas y cortas. */
export function normalizarSalida(cruda: SalidaChatCruda): { respuesta: string; estado: EstadoJasito; sugerencias: string[] } {
  const estado = (ESTADOS_JASITO as readonly string[]).includes(cruda.estado) ? (cruda.estado as EstadoJasito) : 'consultando'
  const respuesta = cruda.respuesta.trim().slice(0, MAX_RESPUESTA)
  const sugerencias = [...new Set(cruda.sugerencias.map((s) => s.trim()).filter((s) => s.length > 0 && s.length <= MAX_SUGERENCIA))]
    .slice(0, MAX_SUGERENCIAS)
  return { respuesta, estado, sugerencias }
}
