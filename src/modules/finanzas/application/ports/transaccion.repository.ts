import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { MetodoPago, TipoTransaccion, Transaccion } from '../../domain/transaccion'

export interface DatosTransaccion {
  tipo: TipoTransaccion
  categoriaId?: string | null
  importe: string
  fecha: string
  descripcion: string
  actividadId?: string | null
  estacaId?: string | null
  metodoPago: MetodoPago
  comprobante?: string | null
}
export interface FiltroTransacciones {
  estacaId?: string
  tipo?: TipoTransaccion
  desde?: string
  hasta?: string
  q?: string
  categoriaId?: string
  actividadId?: string
  page: number
  limit: number
}
export interface ResumenFinanciero {
  ingresos: string
  egresos: string
  balance: string
  asistentes: number
  costoPorAsistente: string | null
}
export abstract class TransaccionRepository {
  abstract listar(filtro: FiltroTransacciones, scope: StakeScope): Promise<{ items: Transaccion[]; total: number }>
  abstract exportar(filtro: Omit<FiltroTransacciones, 'page' | 'limit'>, scope: StakeScope): Promise<Transaccion[]>
  abstract buscar(id: string, scope: StakeScope): Promise<Transaccion | null>
  abstract crear(datos: DatosTransaccion, actorId: string): Promise<Transaccion>
  abstract editar(id: string, datos: Partial<DatosTransaccion>, scope: StakeScope): Promise<Transaccion | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
  abstract referenciasValidas(datos: Partial<DatosTransaccion>, estacaId: string | null): Promise<boolean>
  abstract resumen(filtro: Omit<FiltroTransacciones, 'page' | 'limit'>,
    scope: StakeScope): Promise<ResumenFinanciero>
}
