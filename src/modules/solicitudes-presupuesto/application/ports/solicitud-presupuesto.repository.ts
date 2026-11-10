import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { EstadoSolicitud, SolicitudPresupuesto } from '../../domain/solicitud-presupuesto'

export interface DatosSolicitud {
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
  items: { descripcion: string; monto: string }[]
  liderOrganizacion: string
  presidencia: string
  responsableComprobantes: string
}
export interface FiltroSolicitudes {
  estacaId?: string
  estado?: EstadoSolicitud
  q?: string
  page: number
  limit: number
}
export interface CambioEstado {
  estado: EstadoSolicitud
  fecha: string
  numeroComprobante?: string | null
  notasAuditoria?: string | null
}

export abstract class SolicitudPresupuestoRepository {
  abstract listar(filtro: FiltroSolicitudes, scope: StakeScope): Promise<{ items: SolicitudPresupuesto[]; total: number }>
  abstract buscar(id: string, scope: StakeScope): Promise<SolicitudPresupuesto | null>
  abstract crear(datos: DatosSolicitud, actorId: string): Promise<SolicitudPresupuesto>
  // Solo actúan si la solicitud sigue en el estado esperado; devuelven null si ya cambió o no existe.
  abstract editar(id: string, datos: DatosSolicitud, scope: StakeScope): Promise<SolicitudPresupuesto | null>
  abstract avanzar(id: string, desde: EstadoSolicitud, cambio: CambioEstado,
    scope: StakeScope): Promise<SolicitudPresupuesto | null>
  // Corrige comprobante y notas; solo actúa si la solicitud sigue Reportada.
  abstract editarRendicion(id: string, rendicion: { numeroComprobante: string | null; notasAuditoria: string | null },
    scope: StakeScope): Promise<SolicitudPresupuesto | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
  abstract referenciasValidas(datos: Pick<DatosSolicitud, 'actividadId'>, estacaId: string | null): Promise<boolean>
}
