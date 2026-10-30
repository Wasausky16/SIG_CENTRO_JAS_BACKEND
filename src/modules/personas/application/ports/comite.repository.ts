import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { TipoDocumento } from '../../../proteccion-datos/application/ports/document-protector'
import type { CargoComite, PosicionComite } from '../../domain/comite'

export interface FiltroComite {
  q?: string
  cargo?: string
  // centro = Presidencia; estaca y barrio = líderes JAS por Estaca y barrio.
  alcance?: 'centro' | 'estaca' | 'barrio'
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

// Documento ya protegido (cifrado + índice ciego) que se guarda junto con el cargo, en la misma transacción.
export interface DocumentoPersona {
  tipoDocumento: TipoDocumento
  cifrado: string
  indice: string
}

export abstract class ComiteRepository {
  abstract listar(filtro: FiltroComite, scope: StakeScope): Promise<{ items: CargoComite[]; total: number }>
  abstract posiciones(): Promise<PosicionComite[]>
  abstract posicion(id: string): Promise<PosicionComite | null>
  abstract persona(id: string, scope: StakeScope):
    Promise<{ estacaId: string; activo: boolean; tieneDocumento: boolean } | null>
  abstract cargo(id: string, scope: StakeScope): Promise<CargoComite | null>
  abstract barrioValido(id: string, estacaId: string): Promise<boolean>
  abstract crear(datos: DatosCargo, actorId: string, documento?: DocumentoPersona): Promise<CargoComite>
  // Si la persona se queda sin cargo activo de Centro, su documento se borra en la misma transacción.
  abstract editar(id: string, datos: DatosCargo, scope: StakeScope, actorId: string,
    documento?: DocumentoPersona): Promise<CargoComite | null>
}
