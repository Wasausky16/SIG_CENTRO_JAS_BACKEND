import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { randomBytes } from 'node:crypto'
import {
  AccionNoPermitida, AlcanceInvalido, CorreoDuplicado, normalizarCorreo, puedeAsignarRol,
  type RolUsuario, type Usuario, UsuarioNoEncontrado, validarAlcance
} from '../domain/usuario'
import { CodificadorPassword, type CambiosUsuario, UsuariosRepository } from './ports/usuarios.repository'

export interface Actor { id: string; role: RolUsuario }

@Injectable()
export class GestionarUsuarios {
  constructor(
    private readonly usuarios: UsuariosRepository,
    private readonly passwords: CodificadorPassword,
    private readonly auditLog: AuditLog
  ) {}

  listar(page: number, limit: number) { return this.usuarios.listar(page, limit) }

  async obtener(id: string): Promise<Usuario> {
    const usuario = await this.usuarios.buscarPorId(id)
    if (!usuario) throw new UsuarioNoEncontrado()
    return usuario
  }

  async crear(
    actor: Actor,
    data: { email: string; displayName: string; role: RolUsuario; stakeId?: string | null }
  ) {
    this.verificarAsignacion(actor, data.role)
    const stakeId = data.stakeId ?? null
    this.verificarAlcance(data.role, stakeId)
    const email = normalizarCorreo(data.email)
    if (await this.usuarios.buscarPorCorreo(email)) throw new CorreoDuplicado()
    const passwordTemporal = randomBytes(24).toString('base64url')
    const usuario = await this.usuarios.crear({
      email, displayName: data.displayName.trim(), role: data.role, stakeId,
      passwordHash: await this.passwords.hash(passwordTemporal)
    })
    await this.auditLog.record({ actorUserId: actor.id, action: 'usuario.creado', entity: 'usuario', entityId: usuario.id })
    return { usuario, passwordTemporal }
  }

  async editar(actor: Actor, id: string, cambios: CambiosUsuario): Promise<Usuario> {
    const actual = await this.obtener(id)
    this.verificarObjetivo(actor, actual)
    if (cambios.role !== undefined) {
      if (id === actor.id) throw new AccionNoPermitida('No puedes cambiar tu propio rol')
      this.verificarAsignacion(actor, cambios.role)
    }
    // El alcance final (rol + Estaca) debe seguir siendo coherente aunque solo cambie uno de los dos.
    if (cambios.role !== undefined || cambios.stakeId !== undefined) {
      this.verificarAlcance(
        cambios.role ?? actual.role,
        cambios.stakeId !== undefined ? cambios.stakeId : actual.stakeId
      )
    }
    const email = cambios.email === undefined ? undefined : normalizarCorreo(cambios.email)
    if (email && email !== normalizarCorreo(actual.email) && await this.usuarios.buscarPorCorreo(email)) {
      throw new CorreoDuplicado()
    }
    const actualizado = await this.usuarios.editar(id, {
      ...(email !== undefined ? { email } : {}),
      ...(cambios.displayName !== undefined ? { displayName: cambios.displayName.trim() } : {}),
      ...(cambios.role !== undefined ? { role: cambios.role } : {}),
      ...(cambios.stakeId !== undefined ? { stakeId: cambios.stakeId } : {})
    })
    if (!actualizado) throw new UsuarioNoEncontrado()
    await this.auditLog.record({ actorUserId: actor.id, action: 'usuario.editado', entity: 'usuario', entityId: id,
      metadata: { campos: Object.keys(cambios) } })
    return actualizado
  }

  async cambiarEstado(actor: Actor, id: string, activo: boolean): Promise<Usuario> {
    const actual = await this.obtener(id)
    this.verificarObjetivo(actor, actual)
    if (!activo && id === actor.id) throw new AccionNoPermitida('No puedes desactivar tu propia cuenta')
    const actualizado = await this.usuarios.cambiarEstado(id, activo)
    if (!actualizado) throw new UsuarioNoEncontrado()
    await this.auditLog.record({ actorUserId: actor.id, action: activo ? 'usuario.activado' : 'usuario.desactivado',
      entity: 'usuario', entityId: id })
    return actualizado
  }

  async restablecerPassword(actor: Actor, id: string) {
    if (actor.role !== 'admin') throw new AccionNoPermitida('Solo admin puede restablecer contraseñas')
    await this.obtener(id)
    const passwordTemporal = randomBytes(24).toString('base64url')
    const passwordHash = await this.passwords.hash(passwordTemporal)
    await this.auditLog.recordOrFail({
      actorUserId: actor.id, action: 'usuario.password.restablecido', entity: 'usuario', entityId: id
    })
    const usuario = await this.usuarios.restablecerPassword(id, passwordHash)
    if (!usuario) throw new UsuarioNoEncontrado()
    return { usuario, passwordTemporal }
  }

  private verificarAlcance(role: RolUsuario, stakeId: string | null) {
    const problema = validarAlcance(role, stakeId)
    if (problema) throw new AlcanceInvalido(problema)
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
