import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Integrante } from '../../domain/asistente'
import type { AcuerdoSeguimiento } from '../../domain/seguimiento'

export interface ReunionAsistente {
  id: string
  titulo: string
  iniciaEn: Date
  proximaEl: string | null
  estacaId: string | null
}

export interface NuevaEjecucion {
  usuarioId: string
  reunionId: string
  modelo: string
  estado: 'ok' | 'sin_propuestas' | 'error'
  tokensEntrada: number
  tokensSalida: number
  tokensCacheLectura: number
  tokensCacheEscritura: number
  costoUsd: number
  duracionMs: number
  acuerdosPropuestos: number
}

export interface RevisionEjecucion { aceptados: number; editados: number; descartados: number }

export abstract class AsistenteRepository {
  /** La reunión solo si el usuario puede verla según su alcance de Estaca. */
  abstract reunionVisible(id: string, scope: StakeScope): Promise<ReunionAsistente | null>
  /** Integrantes activos de la Presidencia (y de la Estaca de la reunión, si la tiene). */
  abstract integrantes(estacaId: string | null): Promise<Integrante[]>
  abstract contarEjecuciones(usuarioId: string, desde: Date): Promise<number>
  abstract gastoEstimadoUsd(desde: Date): Promise<number>
  abstract registrarEjecucion(datos: NuevaEjecucion): Promise<string>
  /** Solo quien hizo el análisis puede registrar su revisión. Devuelve false si no existe o no es suyo. */
  abstract registrarRevision(id: string, usuarioId: string, revision: RevisionEjecucion): Promise<boolean>
  abstract acuerdosParaSeguimiento(scope: StakeScope, desde: Date): Promise<AcuerdoSeguimiento[]>
  abstract personaDeUsuario(usuarioId: string): Promise<string | null>
}
