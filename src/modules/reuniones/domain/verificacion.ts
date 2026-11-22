import type { EstadoAcuerdo } from './reunion'

// Quién puede dar por verificado un acuerdo (y reportar en nombre de otra persona).
export const ROLES_VERIFICADORES = ['admin', 'presidenta', 'vicepresidente'] as const
export const ESTADOS_ABIERTOS: readonly EstadoAcuerdo[] = ['Pendiente', 'En Progreso']
// Un acuerdo reportado o verificado ya no cambia de texto, responsable ni plazo: sería reescribir lo que se verificó.
export const ESTADOS_CERRADOS: readonly EstadoAcuerdo[] = ['Reportado', 'Cumplido']
export const MAX_NOTA = 1000

export const esVerificador = (rol: string) => (ROLES_VERIFICADORES as readonly string[]).includes(rol)

/** Limpia la nota opcional del reporte o la verificación. */
export const limpiarNota = (nota: string | null | undefined): string | null => nota?.trim().slice(0, MAX_NOTA) || null

/**
 * ¿Puede esta persona reportar el avance? El responsable lo reporta por sí mismo; presidencia o administración pueden
 * hacerlo en su nombre. Cualquier otro editor no: nadie declara el cumplimiento de otro.
 */
export const puedeReportar = (rol: string, personaId: string | null, responsableId: string | null) =>
  esVerificador(rol) || (personaId !== null && personaId === responsableId)

/**
 * ¿Puede verificar? Solo presidencia o administración, y no su propio acuerdo (separación de funciones): quien lo hizo
 * no es quien lo da por bueno. La administración técnica queda exenta para no bloquear al Centro si falta quien verifique.
 */
export const puedeVerificar = (rol: string, personaId: string | null, responsableId: string | null) =>
  esVerificador(rol) && (rol === 'admin' || personaId === null || personaId !== responsableId)
