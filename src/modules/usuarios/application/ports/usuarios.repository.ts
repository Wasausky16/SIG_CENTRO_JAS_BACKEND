import type { RolUsuario, Usuario } from '../../domain/usuario'

export interface NuevoUsuario {
  email: string
  displayName: string
  role: RolUsuario
  stakeId: string | null
  passwordHash: string
}

export interface CambiosUsuario {
  email?: string
  displayName?: string
  role?: RolUsuario
  stakeId?: string | null
}

export abstract class UsuariosRepository {
  abstract listar(page: number, limit: number): Promise<{ items: Usuario[]; total: number }>
  abstract buscarPorId(id: string): Promise<Usuario | null>
  abstract buscarPorCorreo(email: string): Promise<Usuario | null>
  abstract crear(nuevo: NuevoUsuario): Promise<Usuario>
  abstract editar(id: string, cambios: CambiosUsuario): Promise<Usuario | null>
  abstract cambiarEstado(id: string, activo: boolean): Promise<Usuario | null>
  abstract restablecerPassword(id: string, passwordHash: string): Promise<Usuario | null>
}

export abstract class CodificadorPassword {
  abstract hash(password: string): Promise<string>
}
