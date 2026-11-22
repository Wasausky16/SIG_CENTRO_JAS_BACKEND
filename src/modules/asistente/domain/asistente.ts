import { DomainError } from '../../../common/domain-error'

// Integrante de la Presidencia: lo único que se comparte con el modelo es su nombre, nunca su id ni sus datos de contacto.
export interface Integrante { id: string; nombre: string }

// Lo que devuelve el modelo: texto libre que el dominio valida y normaliza antes de mostrarlo.
export interface AcuerdoCrudo { texto: string; responsable: string | null; plazo: string | null }
export interface UsoModelo {
  modelo: string
  tokensEntrada: number
  tokensSalida: number
  tokensCacheLectura: number
  tokensCacheEscritura: number
}
export interface SalidaExtraccion { resumen: string; acuerdos: AcuerdoCrudo[]; uso: UsoModelo }

export interface PropuestaAcuerdo {
  texto: string
  responsableId: string | null
  // Cómo lo nombraron en las notas; sirve para que la persona revise cuando no hubo coincidencia única.
  responsableMencionado: string | null
  candidatos: Integrante[]
  plazo: string | null
  requiereRevision: boolean
  motivosRevision: string[]
}
export interface BorradorAcuerdos { resumen: string; acuerdos: PropuestaAcuerdo[]; advertencias: string[] }

export class AsistenteNoDisponible extends DomainError {
  constructor(motivo = 'El asistente no está disponible') { super(motivo) }
}
export class ReunionNoDisponible extends DomainError {
  constructor() { super('Reunión no encontrada o fuera de alcance') }
}
export class MinutaInvalida extends DomainError {
  constructor(motivo: string) { super(motivo) }
}
export class CuotaDiariaExcedida extends DomainError {
  constructor(limite: number) { super(`Alcanzaste el límite de ${limite} análisis por día. Intenta mañana.`) }
}
export class TopeMensualAlcanzado extends DomainError {
  constructor() { super('El asistente alcanzó su tope de gasto mensual. Vuelve a estar disponible el mes próximo.') }
}
// Si el proveedor llegó a responder (aunque la respuesta no sirva), ya cobró esos tokens: el error los lleva para que el gasto
// y el tope mensual no se subestimen.
export class ProveedorIAError extends DomainError {
  constructor(motivo = 'El servicio de IA no respondió correctamente', readonly uso?: UsoModelo) { super(motivo) }
}
export class RespuestaIAInvalida extends DomainError {
  constructor(readonly uso?: UsoModelo) { super('El servicio de IA devolvió una respuesta que no se pudo interpretar') }
}

/** Tokens que el proveedor ya consumió antes de fallar, si el error los trae. */
export function usoDelError(error: unknown): UsoModelo | null {
  return error instanceof ProveedorIAError || error instanceof RespuestaIAInvalida ? error.uso ?? null : null
}
export class EjecucionNoEncontrada extends DomainError {
  constructor() { super('Análisis no encontrado') }
}

export const ZONA_HORARIA = 'America/Lima'
// Lima no usa horario de verano: el desfase es fijo.
export const DESFASE_LIMA = '-05:00'
export const MAX_ACUERDOS_POR_MINUTA = 30
// Misma cota que el texto de un acuerdo en la API de reuniones.
export const MAX_TEXTO_ACUERDO = 5000
