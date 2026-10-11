import { Injectable } from '@nestjs/common'
import { randomBytes } from 'node:crypto'
import {
  AccionNoPermitida, CorreoDuplicado, normalizarCorreo, puedeAsignarRol,
  type RolUsuario, type Usuario, UsuarioNoEncontrado
} from '../domain/usuario'
import { CodificadorPassword, type CambiosUsuario, UsuariosRepository } from './ports/usuarios.repository'

export interface Actor { id: string; role: RolUsuario }

@Injectable()
export class GestionarUsuarios {
  constructor(
    private readonly usuarios: UsuariosRepository,
    private readonly passwords: CodificadorPassword
  ) {}

  listar(page: number, limit: number) { return this.usuarios.listar(page, limit) }

  async obtener(id: string): Promise<Usuario> {
    const usuario = await this.usuarios.buscarPorId(id)
    if (!usuario) throw new UsuarioNoEncontrado()
    return usuario
  }

  async crear(actor: Actor, data: { email: string; displayName: string; role: RolUsuario }) {
    this.verificarAsignacion(actor, data.role)
    const email = normalizarCorreo(data.email)
    if (await this.usuarios.buscarPorCorreo(email)) throw new CorreoDuplicado()
    const passwordTemporal = randomBytes(24).toString('base64url')
    const usuario = await this.usuarios.crear({
      email, displayName: data.displayName.trim(), role: data.role,
      passwordHash: await this.passwords.hash(passwordTemporal)
    })
    return { usuario, passwordTemporal }
  }

  async editar(actor: Actor, id: string, cambios: CambiosUsuario): Promise<Usuario> {
    const actual = await this.obtener(id)
    this.verificarObjetivo(actor, actual)
    if (cambios.role !== undefined) {
      if (id === actor.id) throw new AccionNoPermitida('No puedes cambiar tu propio rol')
      this.verificarAsignacion(actor, cambios.role)
    }
    const email = cambios.email === undefined ? undefined : normalizarCorreo(cambios.email)
    if (email && email !== normalizarCorreo(actual.email) && await this.usuarios.buscarPorCorreo(email)) {
      throw new CorreoDuplicado()
    }
    const actualizado = await this.usuarios.editar(id, {
      ...(email !== undefined ? { email } : {}),
      ...(cambios.displayName !== undefined ? { displayName: cambios.displayName.trim() } : {}),
      ...(cambios.role !== undefined ? { role: cambios.role } : {})
    })
    if (!actualizado) throw new UsuarioNoEncontrado()
    return actualizado
  }

  async cambiarEstado(actor: Actor, id: string, activo: boolean): Promise<Usuario> {
    const actual = await this.obtener(id)
    this.verificarObjetivo(actor, actual)
    if (!activo && id === actor.id) throw new AccionNoPermitida('No puedes desactivar tu propia cuenta')
    const actualizado = await this.usuarios.cambiarEstado(id, activo)
    if (!actualizado) throw new UsuarioNoEncontrado()
    return actualizado
  }

  private verificarAsignacion(actor: Actor, nuevo: RolUsuario) {
    if (!puedeAsignarRol(actor.role, nuevo)) {
      throw new AccionNoPermitida('No puedes asignar un rol superior al tuyo')
    }
  }

  private verificarObjetivo(actor: Actor, actual: Usuario) {
    if (!puedeAsignarRol(actor.role, actual.role)) {
      throw new AccionNoPermitida('No puedes gestionar un usuario de rol superior al tuyo')
    }
  }
}
