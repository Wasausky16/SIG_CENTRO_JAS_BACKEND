import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Estaca } from '../../domain/estaca'

// Puerto: lo que el caso de uso NECESITA, sin decir cómo se guarda.
// Es clase abstracta para poder usarla directamente como token de inyección de NestJS.
export abstract class EstacaRepository {
  // `scope` limita lo visible: un rol de Estaca solo ve la suya.
  abstract listar(incluirInactivas?: boolean, scope?: StakeScope): Promise<Estaca[]>
  abstract buscarPorId(id: string): Promise<Estaca | null>
  abstract buscarPorNombre(nombre: string): Promise<Estaca | null>
  abstract buscarPorCodigo(codigo: string): Promise<Estaca | null>
  abstract crear(datos: { codigo: string; nombre: string }): Promise<Estaca>
  abstract editar(id: string, datos: { codigo?: string; nombre?: string }): Promise<Estaca | null>
  abstract desactivar(id: string): Promise<Estaca | null>
}
