import { GestionarUsuarios } from '../src/modules/usuarios/application/gestionar-usuarios.use-case'
import {
  CodificadorPassword, type CambiosUsuario, type NuevoUsuario, UsuariosRepository
} from '../src/modules/usuarios/application/ports/usuarios.repository'
import {
  AccionNoPermitida, CorreoDuplicado, UltimoAdminActivo, type Usuario
} from '../src/modules/usuarios/domain/usuario'
import { AuditLogService } from '../src/modules/auditoria/application/audit-log.service'
import { InMemoryAuditRepository } from './support/in-memory-audit'

const ESTACA_TEST = '11111111-1111-4111-8111-111111111111'

class UsuariosEnMemoria extends UsuariosRepository {
  readonly datos = new Map<string, Usuario>()
  readonly hashes = new Map<string, string>()
  readonly revocados: string[] = []

  async listar(page: number, limit: number) {
    const todos = [...this.datos.values()].sort((a, b) => a.email.localeCompare(b.email))
    return { items: todos.slice((page - 1) * limit, page * limit), total: todos.length }
  }
  async buscarPorId(id: string) { return this.datos.get(id) ?? null }
  async buscarPorCorreo(email: string) {
    return [...this.datos.values()].find((u) => u.email.toLowerCase() === email.toLowerCase()) ?? null
  }
  async crear(nuevo: NuevoUsuario) {
    if (await this.buscarPorCorreo(nuevo.email)) throw new CorreoDuplicado()
    const ahora = new Date()
    const usuario: Usuario = {
      id: crypto.randomUUID(), email: nuevo.email, displayName: nuevo.displayName,
      role: nuevo.role, stakeId: nuevo.stakeId, isActive: true, mustChangePassword: true,
      createdAt: ahora, updatedAt: ahora
    }
    this.datos.set(usuario.id, usuario)
    this.hashes.set(usuario.id, nuevo.passwordHash)
    return usuario
  }
  async editar(id: string, cambios: CambiosUsuario) {
    const usuario = this.datos.get(id)
    if (!usuario) return null
    if (usuario.role === 'admin' && usuario.isActive && cambios.role && cambios.role !== 'admin' &&
      [...this.datos.values()].filter((u) => u.role === 'admin' && u.isActive).length === 1) {
      throw new UltimoAdminActivo()
    }
    if (cambios.role && cambios.role !== usuario.role) this.revocados.push(id)
    Object.assign(usuario, cambios, { updatedAt: new Date() })
    return usuario
  }
  async cambiarEstado(id: string, activo: boolean) {
    const usuario = this.datos.get(id)
    if (!usuario) return null
    if (!activo && usuario.role === 'admin' && usuario.isActive &&
      [...this.datos.values()].filter((u) => u.role === 'admin' && u.isActive).length === 1) {
      throw new UltimoAdminActivo()
    }
    usuario.isActive = activo
    if (!activo) this.revocados.push(id)
    return usuario
  }
  async restablecerPassword(id: string, passwordHash: string) {
    const usuario = this.datos.get(id)
    if (!usuario) return null
    this.hashes.set(id, passwordHash)
    usuario.mustChangePassword = true
    this.revocados.push(id)
    return usuario
  }
}

class HashPrueba extends CodificadorPassword {
  async hash(password: string) { return `hash:${password}` }
}

describe('gestión de usuarios', () => {
  let repo: UsuariosEnMemoria
  let gestion: GestionarUsuarios
  let admin: Usuario
  let presidenta: Usuario
  let vicepresidente: Usuario
  let audit: InMemoryAuditRepository

  beforeEach(async () => {
    repo = new UsuariosEnMemoria()
    audit = new InMemoryAuditRepository()
    gestion = new GestionarUsuarios(repo, new HashPrueba(), new AuditLogService(audit))
    admin = await repo.crear({ email: 'admin@example.test', displayName: 'Admin', role: 'admin', stakeId: null, passwordHash: 'x' })
    presidenta = await repo.crear({ email: 'presidenta@example.test', displayName: 'Presidenta', role: 'presidenta', stakeId: null, passwordHash: 'x' })
    vicepresidente = await repo.crear({ email: 'vicepresidente@example.test', displayName: 'Vicepresidente', role: 'vicepresidente', stakeId: null, passwordHash: 'x' })
  })

  it('crea una clave aleatoria solo en el resultado inicial y fuerza su cambio', async () => {
    const primero = await gestion.crear(admin, { email: ' Persona@Example.Test ', displayName: ' Persona ', role: 'lectura', stakeId: ESTACA_TEST })
    const segundo = await gestion.crear(admin, { email: 'otra@example.test', displayName: 'Otra', role: 'lectura', stakeId: ESTACA_TEST })
    expect(primero.usuario).toMatchObject({ email: 'persona@example.test', displayName: 'Persona', mustChangePassword: true })
    expect(primero.passwordTemporal).not.toBe(segundo.passwordTemporal)
    expect(repo.hashes.get(primero.usuario.id)).toBe(`hash:${primero.passwordTemporal}`)
    expect(primero.usuario).not.toHaveProperty('passwordHash')
    expect(await gestion.obtener(primero.usuario.id)).not.toHaveProperty('passwordTemporal')
  })

  it('rechaza correo repetido sin distinguir mayúsculas', async () => {
    await expect(gestion.crear(admin, {
      email: 'ADMIN@EXAMPLE.TEST', displayName: 'Repetido', role: 'lectura', stakeId: ESTACA_TEST
    })).rejects.toBeInstanceOf(CorreoDuplicado)
    await expect(gestion.editar(admin, vicepresidente.id, { email: 'ADMIN@example.test' }))
      .rejects.toBeInstanceOf(CorreoDuplicado)
  })

  it('impide asignar roles superiores y reservar admin para admin', async () => {
    await expect(gestion.crear(vicepresidente, {
      email: 'alto@example.test', displayName: 'Alto', role: 'presidenta'
    })).rejects.toBeInstanceOf(AccionNoPermitida)
    await expect(gestion.crear(presidenta, {
      email: 'nuevo@example.test', displayName: 'Nuevo', role: 'admin'
    })).rejects.toBeInstanceOf(AccionNoPermitida)
    await expect(gestion.editar(vicepresidente, presidenta.id, { role: 'lectura', stakeId: ESTACA_TEST }))
      .rejects.toBeInstanceOf(AccionNoPermitida)
  })

  it('impide cambiar el propio rol y desactivarse', async () => {
    await expect(gestion.editar(admin, admin.id, { role: 'admin' }))
      .rejects.toBeInstanceOf(AccionNoPermitida)
    await expect(gestion.cambiarEstado(admin, admin.id, false))
      .rejects.toBeInstanceOf(AccionNoPermitida)
  })

  it('conserva al último admin activo y revoca sesiones al cambiar rol o desactivar', async () => {
    await expect(repo.cambiarEstado(admin.id, false)).rejects.toBeInstanceOf(UltimoAdminActivo)
    await expect(repo.editar(admin.id, { role: 'lectura' })).rejects.toBeInstanceOf(UltimoAdminActivo)
    await expect(gestion.editar(admin, admin.id, { role: 'lectura', stakeId: ESTACA_TEST }))
      .rejects.toBeInstanceOf(AccionNoPermitida)
    const otroAdmin = await repo.crear({
      email: 'admin2@example.test', displayName: 'Segundo', role: 'admin', stakeId: null, passwordHash: 'x'
    })
    await gestion.editar(admin, otroAdmin.id, { role: 'lectura', stakeId: ESTACA_TEST })
    expect(repo.revocados).toContain(otroAdmin.id)
    await expect(gestion.cambiarEstado(admin, admin.id, false))
      .rejects.toBeInstanceOf(AccionNoPermitida)
    await gestion.cambiarEstado(admin, vicepresidente.id, false)
    expect(repo.revocados).toContain(vicepresidente.id)
    await gestion.cambiarEstado(admin, vicepresidente.id, true)
    expect((await gestion.obtener(vicepresidente.id)).isActive).toBe(true)
  })

  it('pagina con total consistente', async () => {
    expect(await gestion.listar(2, 2)).toMatchObject({ total: 3 })
    expect((await gestion.listar(2, 2)).items).toHaveLength(1)
  })

  it('restablece con clave temporal, revoca sesiones y audita sin la clave', async () => {
    const resultado = await gestion.restablecerPassword(admin, vicepresidente.id)
    expect(resultado.usuario.mustChangePassword).toBe(true)
    expect(repo.hashes.get(vicepresidente.id)).toBe(`hash:${resultado.passwordTemporal}`)
    expect(repo.revocados).toContain(vicepresidente.id)
    expect(audit.items[0].action).toBe('usuario.password.restablecido')
    expect(JSON.stringify(audit.items)).not.toContain(resultado.passwordTemporal)
    await expect(gestion.restablecerPassword(presidenta, vicepresidente.id))
      .rejects.toBeInstanceOf(AccionNoPermitida)
  })

  it('no cambia la clave ni revoca sesiones si falla la auditoría', async () => {
    const anterior = repo.hashes.get(vicepresidente.id)
    audit.fallar = true
    await expect(gestion.restablecerPassword(admin, vicepresidente.id)).rejects.toThrow('Fallo sintético')
    expect(repo.hashes.get(vicepresidente.id)).toBe(anterior)
    expect(repo.revocados).not.toContain(vicepresidente.id)
  })

  it('audita creación, edición, desactivación y activación sin valores personales', async () => {
    const creado = await gestion.crear(admin, { email: 'nuevo@example.test', displayName: 'Nuevo',
      role: 'lectura', stakeId: ESTACA_TEST })
    await gestion.editar(admin, creado.usuario.id, { email: 'editado@example.test' })
    await gestion.cambiarEstado(admin, creado.usuario.id, false)
    await gestion.cambiarEstado(admin, creado.usuario.id, true)
    expect(audit.items.map((item) => item.action)).toEqual([
      'usuario.creado', 'usuario.editado', 'usuario.desactivado', 'usuario.activado'
    ])
    expect(audit.items[1].metadata).toEqual({ campos: ['email'] })
    expect(JSON.stringify(audit.items)).not.toContain('editado@example.test')
  })
})
