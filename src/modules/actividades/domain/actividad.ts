import { DomainError } from '../../../common/domain-error'

export type EstadoActividad = 'Planificada' | 'En Curso' | 'Finalizada' | 'Cancelada'

export interface Actividad {
  id: string
  codigo: string
  titulo: string
  descripcion: string | null
  tipoId: string | null
  estacaId: string | null
  inicio: string | null
  fin: string | null
  lugar: string | null
  estado: EstadoActividad
  coordinadorUsuarioId: string | null
  presupuestoEstimado: string | null
  beneficiariosObjetivo: number | null
  objetivos: string[] | null
  creadoEn: Date
  actualizadoEn: Date
  gastado: string
}

export interface Asignacion { personaId: string; rol: string | null }
export interface ElementoChecklist { id: string; etiqueta: string; completado: boolean; posicion: number }

export class ActividadNoEncontrada extends Error {
  constructor() { super('Actividad no encontrada') }
}
export class EstadoInvalido extends DomainError {
  constructor() { super('Transición de estado no permitida') }
}
export class ReferenciaInvalida extends Error {
  constructor() { super('Referencia inexistente o fuera de alcance') }
}
export class FechasInvalidas extends Error {
  constructor() { super('La fecha final debe ser posterior o igual a la inicial') }
}

export function puedeTransicionar(actual: EstadoActividad, siguiente: EstadoActividad): boolean {
  return siguiente === 'Cancelada' ? actual !== 'Cancelada' :
    (actual === 'Planificada' && siguiente === 'En Curso') ||
    (actual === 'En Curso' && siguiente === 'Finalizada')
}

export function saldoDecimal(estimado: string | null, gastado: string): string {
  const centimos = (valor: string) => {
    const [entero, fraccion = ''] = valor.split('.')
    return BigInt(entero) * 100n + BigInt(fraccion.padEnd(2, '0')) * (entero.startsWith('-') ? -1n : 1n)
  }
  const saldo = centimos(estimado ?? '0') - centimos(gastado)
  const signo = saldo < 0n ? '-' : ''
  const absoluto = saldo < 0n ? -saldo : saldo
  return `${signo}${absoluto / 100n}.${String(absoluto % 100n).padStart(2, '0')}`
}
