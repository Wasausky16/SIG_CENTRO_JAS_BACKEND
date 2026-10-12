import type { StakeScope } from '../../../auth/domain/auth.domain'

export interface ReferenciaFoto { estacaId: string; clave: string | null }

export abstract class FotosPersonaRepository {
  abstract buscar(id: string, scope: StakeScope): Promise<ReferenciaFoto | null>
  abstract personaDeUsuario(id: string): Promise<string | null>
  abstract cambiar(id: string, scope: StakeScope, anterior: string | null, nueva: string | null): Promise<boolean>
}
