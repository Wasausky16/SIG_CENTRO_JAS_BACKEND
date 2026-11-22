import { ZONA_HORARIA } from './asistente'

const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/
const MS_DIA = 86_400_000

const aMilisegundos = (fecha: string) => Date.parse(`${fecha}T00:00:00Z`)
export function esFechaValida(valor: string): boolean {
  if (!FORMATO_FECHA.test(valor)) return false
  const ms = aMilisegundos(valor)
  // Date.parse acepta "2026-02-31" corriéndolo a marzo: se exige que la fecha vuelva igual.
  return !Number.isNaN(ms) && new Date(ms).toISOString().slice(0, 10) === valor
}

export function sumarDias(fecha: string, dias: number): string {
  return new Date(aMilisegundos(fecha) + dias * MS_DIA).toISOString().slice(0, 10)
}

/** Días de `desde` a `hasta` (negativo si `hasta` es anterior). Ambas en formato YYYY-MM-DD. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((aMilisegundos(hasta) - aMilisegundos(desde)) / MS_DIA)
}

// Fecha civil de Lima (YYYY-MM-DD): "hoy" no depende de la zona horaria del servidor.
export function fechaEnLima(instante: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: ZONA_HORARIA, year: 'numeric', month: '2-digit',
    day: '2-digit' }).format(instante)
}
