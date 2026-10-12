// Reglas puras del panel gerencial y de la matriz presupuestal (sin acceso a datos).

export type Calificacion = 'Excelente' | 'Bueno' | 'Regular' | 'Sobregiro'

export interface FilaPlantilla {
  id: string
  codigo: string
  titulo: string
  fecha: string | null
  estado: string
  presupuestoEstimado: string
  gastado: string
  saldo: string
  asistentesMeta: number
  asistentesReales: number
  costoPorAsistente: string | null
  tasaAsistencia: number
  calificacion: Calificacion
}

// Tasa de asistencia (%): sin meta, 100 si hubo asistentes y 0 si no los hubo.
export function tasaAsistencia(meta: number, reales: number): number {
  if (meta > 0) return Math.round((reales / meta) * 100)
  return reales > 0 ? 100 : 0
}

// Excelente: sin sobregiro y ≥ 85 % de la meta · Sobregiro: saldo negativo · Regular: < 60 % · Bueno: el resto.
export function calificar(saldo: number, tasa: number): Calificacion {
  if (saldo >= 0 && tasa >= 85) return 'Excelente'
  if (saldo < 0) return 'Sobregiro'
  if (tasa < 60) return 'Regular'
  return 'Bueno'
}

// Una celda de CSV entre comillas; neutraliza fórmulas (=, +, -, @) para que Excel no las ejecute.
export function celdaCsv(valor: string | number | null): string {
  const texto = valor === null ? '' : String(valor)
  // Un número con signo (p. ej. un saldo negativo) no es una fórmula: se deja tal cual para que siga siendo número.
  const esNumero = /^-?\d+(\.\d+)?$/.test(texto)
  const seguro = !esNumero && /^[\s]*[=+\-@]/u.test(texto) ? `'${texto}` : texto
  return `"${seguro.replaceAll('"', '""')}"`
}
