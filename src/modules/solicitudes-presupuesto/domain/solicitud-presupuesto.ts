import { DomainError } from '../../../common/domain-error'

export const ESTADOS_SOLICITUD = ['Solicitado', 'Desembolsado', 'Reportado'] as const
export type EstadoSolicitud = (typeof ESTADOS_SOLICITUD)[number]

export interface ItemSolicitud {
  id: string
  descripcion: string
  monto: string
}

export interface SolicitudPresupuesto {
  id: string
  codigo: string
  estacaId: string | null
  actividadId: string | null
  depositoAFavorDe: string
  cargo: string
  organizadoPor: string
  fechaActividad: string
  proposito: string
  lugar: string
  participan: string
  cantidadParticipantes: number
  items: ItemSolicitud[]
  total: string
  liderOrganizacion: string
  presidencia: string
  responsableComprobantes: string
  estado: EstadoSolicitud
  numeroComprobante: string | null
  fechaDesembolso: string | null
  fechaReporte: string | null
  notasAuditoria: string | null
  creadoEn: Date
  actualizadoEn: Date
}

// El flujo solo avanza de a un paso: no se reporta lo que no se desembolsó.
export const SIGUIENTE_ESTADO: Record<EstadoSolicitud, EstadoSolicitud | null> = {
  Solicitado: 'Desembolsado',
  Desembolsado: 'Reportado',
  Reportado: null
}

export class SolicitudNoEditable extends DomainError {
  constructor() { super('Solo se puede modificar o eliminar una solicitud que aún está en estado Solicitado') }
}
export class TransicionInvalida extends DomainError {
  constructor(actual: EstadoSolicitud, pedido: EstadoSolicitud) {
    super(`No se puede pasar una solicitud de ${actual} a ${pedido}`)
  }
}
export class RendicionNoEditable extends DomainError {
  constructor() { super('Solo se puede corregir la rendición de una solicitud que ya fue reportada') }
}
