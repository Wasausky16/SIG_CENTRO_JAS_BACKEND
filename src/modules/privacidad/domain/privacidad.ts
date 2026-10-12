import { DomainError } from '../../../common/domain-error'

export type TipoArco = 'acceso' | 'rectificacion' | 'cancelacion' | 'oposicion'
export type EstadoArco = 'recibida' | 'en_proceso' | 'resuelta' | 'rechazada'

export interface Consentimiento {
  id: string
  personaId: string
  finalidad: string
  versionTexto: string
  canal: string
  registradoPor: string | null
  otorgadoEn: Date
  revocadoEn: Date | null
}

export interface SolicitudArco {
  id: string
  personaId: string
  tipo: TipoArco
  estado: EstadoArco
  recibidaEn: Date
  venceEn: Date
  resueltaEn: Date | null
  responsableId: string | null
  motivo: string | null
}

export class RecursoPrivacidadNoEncontrado extends DomainError {
  constructor() { super('Recurso de privacidad no encontrado') }
}

export class TransicionArcoInvalida extends DomainError {
  constructor() { super('Transición de solicitud ARCO no permitida') }
}

// Artículo 69 del Reglamento de la Ley 29733, DS 016-2024-JUS.
export function calcularVencimiento(tipo: TipoArco, recibidaEn: Date): Date {
  const dias = tipo === 'acceso' ? 20 : 10
  const fecha = new Date(recibidaEn)
  fecha.setUTCDate(fecha.getUTCDate() + dias)
  return fecha
}
