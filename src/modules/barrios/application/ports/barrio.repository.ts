import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Barrio } from '../../domain/barrio'

export abstract class BarrioRepository {
  abstract listar(estacaId?: string, incluirInactivos?: boolean, scope?: StakeScope): Promise<Barrio[]>
  abstract buscarPorId(id: string): Promise<Barrio | null>
  abstract buscarPorNombre(estacaId: string, nombre: string): Promise<Barrio | null>
  abstract estacaActiva(id: string): Promise<boolean>
  abstract crear(datos: { estacaId: string; nombre: string }): Promise<Barrio>
  abstract editar(id: string, datos: { estacaId?: string; nombre?: string }): Promise<Barrio | null>
  abstract desactivar(id: string): Promise<Barrio | null>
}
