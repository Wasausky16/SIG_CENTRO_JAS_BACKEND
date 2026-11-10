import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { detectarTipoFoto, extensionDeFoto, FotoInvalida, FotoNoEncontrada, MAX_FOTO_BYTES,
  PersonaNoEncontrada, tipoDeClave } from '../domain/foto'
import { AlmacenamientoArchivos } from './ports/almacenamiento-archivos'
import { FotosPersonaRepository } from './ports/fotos-persona.repository'

@Injectable()
export class GestionarFotos {
  constructor(private readonly personas: FotosPersonaRepository,
    private readonly archivos: AlmacenamientoArchivos, private readonly auditoria: AuditLog) {}

  private async visible(id: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.personas.buscar(id, scope)
    if (!persona || (actor.role === 'voluntario' &&
      await this.personas.personaDeUsuario(actor.id) !== id)) throw new PersonaNoEncontrada()
    return persona
  }

  async leer(id: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.visible(id, actor, scope)
    if (!persona.clave || !tipoDeClave(persona.clave)) throw new FotoNoEncontrada()
    const datos = await this.archivos.leer(persona.clave)
    if (!datos) throw new FotoNoEncontrada()
    await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'persona.foto.leida',
      entity: 'persona', entityId: id })
    return { datos, tipo: tipoDeClave(persona.clave)! }
  }

  async subir(id: string, datos: Buffer, actor: AuthUser, scope: StakeScope) {
    const persona = await this.visible(id, actor, scope)
    if (!canWriteStake(scope, persona.estacaId)) throw new AccessDeniedError()
    const tipo = detectarTipoFoto(datos)
    if (!tipo || datos.length === 0 || datos.length > MAX_FOTO_BYTES) throw new FotoInvalida()
    const nueva = await this.archivos.guardar(datos, extensionDeFoto(tipo))
    try {
      await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'persona.foto.subida',
        entity: 'persona', entityId: id })
      if (!await this.personas.cambiar(id, scope, persona.clave, nueva)) throw new PersonaNoEncontrada()
    } catch (error) {
      await this.archivos.borrar(nueva)
      throw error
    }
    if (persona.clave && tipoDeClave(persona.clave)) await this.archivos.borrar(persona.clave)
    return { disponible: true }
  }

  async eliminar(id: string, actor: AuthUser, scope: StakeScope) {
    const persona = await this.visible(id, actor, scope)
    if (!canWriteStake(scope, persona.estacaId)) throw new AccessDeniedError()
    if (!persona.clave) throw new FotoNoEncontrada()
    await this.auditoria.recordOrFail({ actorUserId: actor.id, action: 'persona.foto.eliminada',
      entity: 'persona', entityId: id })
    if (!await this.personas.cambiar(id, scope, persona.clave, null)) throw new PersonaNoEncontrada()
    if (tipoDeClave(persona.clave)) await this.archivos.borrar(persona.clave)
  }
}
