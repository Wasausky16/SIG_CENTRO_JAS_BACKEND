import type { Estaca } from '../../domain/estaca'

// Puerto: lo que el caso de uso NECESITA, sin decir cómo se guarda.
// Es clase abstracta para poder usarla directamente como token de inyección de NestJS.
export abstract class EstacaRepository {
  abstract listar(): Promise<Estaca[]>
  abstract buscarPorNombre(nombre: string): Promise<Estaca | null>
  abstract buscarPorCodigo(codigo: string): Promise<Estaca | null>
  abstract crear(datos: { codigo: string; nombre: string }): Promise<Estaca>
}
