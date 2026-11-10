import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { TipoDocumento } from '../../../proteccion-datos/application/ports/document-protector'
import type { CargoComite, PosicionComite } from '../../domain/comite'

export interface FiltroComite {
  q?: string
  cargo?: string
  subcomiteId?: string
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
  subcomiteId: string | null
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

// Cuenta bancaria ya protegida (cifrada) más los últimos 4 dígitos para la máscara.
export interface CuentaPersona {
  bancoId: string
  sellada: string
  ultimos4: string
}

export interface DatosPosicion {
  nombre: string
  alcance: PosicionComite['alcance']
  exclusiva: boolean
  subcomiteId: string | null
}
export interface CambiosPosicion {
  nombre?: string
  exclusiva?: boolean
  subcomiteId?: string | null
  activa?: boolean
}

export abstract class ComiteRepository {
  abstract listar(filtro: FiltroComite, scope: StakeScope): Promise<{ items: CargoComite[]; total: number }>
  abstract posiciones(incluirInactivas: boolean): Promise<PosicionComite[]>
  // `posicion` solo devuelve cargos vigentes (para asignar); `posicionCualquiera` incluye los dados de baja (para editar).
  abstract posicion(id: string): Promise<PosicionComite | null>
  abstract posicionCualquiera(id: string): Promise<PosicionComite | null>
  abstract crearPosicion(datos: DatosPosicion): Promise<PosicionComite>
  abstract editarPosicion(id: string, cambios: CambiosPosicion): Promise<PosicionComite | null>
  abstract persona(id: string, scope: StakeScope):
    Promise<{ estacaId: string; activo: boolean; tieneDocumento: boolean } | null>
  abstract cargo(id: string, scope: StakeScope): Promise<CargoComite | null>
  abstract barrioValido(id: string, estacaId: string): Promise<boolean>
  abstract catalogoValido(id: string, tipo: 'subcommittee' | 'bank'): Promise<boolean>
  abstract cuentaSellada(personaId: string): Promise<{ banco: string; sellada: string } | null>
  abstract crear(datos: DatosCargo, actorId: string, documento?: DocumentoPersona,
    cuenta?: CuentaPersona): Promise<CargoComite>
  // Si la persona se queda sin cargo activo de Centro, su documento se borra en la misma transacción.
  abstract editar(id: string, datos: DatosCargo, scope: StakeScope, actorId: string,
    documento?: DocumentoPersona, cuenta?: CuentaPersona): Promise<CargoComite | null>
}
