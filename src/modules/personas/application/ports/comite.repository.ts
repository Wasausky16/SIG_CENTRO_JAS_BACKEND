import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { CargoComite, PosicionComite } from '../../domain/comite'

export interface FiltroComite {
  q?: string
  cargo?: string
  activo?: boolean
  page: number
  limit: number
}
export interface DatosCargo {
  personaId: string
  positionId: string
  estacaId: string | null
  barrioId: string | null
  iniciaEn: string | null
  terminaEn: string | null
  activo: boolean
}

export abstract class ComiteRepository {
  abstract listar(filtro: FiltroComite, scope: StakeScope): Promise<{ items: CargoComite[]; total: number }>
  abstract posiciones(): Promise<PosicionComite[]>
  abstract posicion(id: string): Promise<PosicionComite | null>
  abstract persona(id: string, scope: StakeScope): Promise<{ estacaId: string; activo: boolean } | null>
  abstract cargo(id: string, scope: StakeScope): Promise<CargoComite | null>
  abstract barrioValido(id: string, estacaId: string): Promise<boolean>
  abstract crear(datos: DatosCargo, actorId: string): Promise<CargoComite>
  abstract editar(id: string, datos: DatosCargo, scope: StakeScope, actorId: string): Promise<CargoComite | null>
}
