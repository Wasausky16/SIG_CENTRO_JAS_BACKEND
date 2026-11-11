import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type AuthUser, type StakeScope, type UserRole } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { DocumentProtector, type TipoDocumento } from '../../proteccion-datos/application/ports/document-protector'
import { SecretProtector } from '../../proteccion-datos/application/ports/secret-protector'
import { CargoNoEncontrado, CargoTerritorioInvalido, CuentaNoPermitida, SubcomiteSoloPresidencia, CuentaNoRegistrada, DocumentoNoPermitido,
  DocumentoRequerido } from '../domain/comite'
import { CatalogoInvalido, LimiteRevelacionesAlcanzado } from '../domain/persona'
import {
  ComiteRepository, type CambiosPosicion, type CuentaPersona, type DatosCargo, type DatosPosicion, type DocumentoPersona,
  type FiltroComite
} from './ports/comite.repository'

// Los miembros de la Presidencia (cargos de Centro) son los únicos con documento y cuenta bancaria registrados.
export interface DocumentoEntrante { dni?: string; tipoDocumento?: TipoDocumento }
export interface CuentaEntrante { bancoId?: string; cuentaBancaria?: string }

const MAX_REVELACIONES_POR_HORA = 30
// Quienes pueden revelar la cuenta son los únicos que ven también el banco y su máscara en los listados.
const ROLES_CON_CUENTA: readonly UserRole[] = ['admin', 'presidenta']

@Injectable()
export class GestionarComite {
  constructor(private readonly repo: ComiteRepository, private readonly dni: DocumentProtector,
    private readonly secretos: SecretProtector, private readonly auditoria: AuditLog) {}

  async listar(filtro: FiltroComite, scope: StakeScope, actor: Pick<AuthUser, 'role'>) {
    const resultado = await this.repo.listar(filtro, scope)
    const items = ROLES_CON_CUENTA.includes(actor.role) ? resultado.items :
      resultado.items.map((c) => ({ ...c, bancoId: null, banco: null, cuentaMascara: null }))
    return { items, total: resultado.total, page: filtro.page, limit: filtro.limit }
  }

  // Los cargos dados de baja solo los ve quien los administra; el resto ve los vigentes para asignar.
  posiciones(incluirInactivas: boolean, actor: Pick<AuthUser, 'role'>) {
    return this.repo.posiciones(incluirInactivas && ROLES_CON_CUENTA.includes(actor.role))
  }

  async crearPosicion(datos: DatosPosicion, actorId: string) {
    await this.validarSubcomite(datos.alcance, datos.subcomiteId)
    const posicion = await this.repo.crearPosicion(datos)
    await this.auditoria.recordOrFail({ actorUserId: actorId, action: 'comite.cargo_catalogo.creado',
      entity: 'cargo_catalogo', entityId: posicion.id })
    return posicion
  }

  async editarPosicion(id: string, cambios: CambiosPosicion, actorId: string) {
    const actual = await this.repo.posicionCualquiera(id)
    if (!actual) throw new CargoNoEncontrado()
    if (cambios.subcomiteId !== undefined) await this.validarSubcomite(actual.alcance, cambios.subcomiteId)
    const posicion = await this.repo.editarPosicion(id, cambios)
    if (!posicion) throw new CargoNoEncontrado()
    await this.auditoria.recordOrFail({ actorUserId: actorId,
      action: cambios.activa === false ? 'comite.cargo_catalogo.desactivado' : 'comite.cargo_catalogo.editado',
      entity: 'cargo_catalogo', entityId: id })
    return posicion
  }

  // Un cargo solo se agrupa en un subcomité si es de la Presidencia y el subcomité existe y está vigente.
  private async validarSubcomite(alcance: DatosPosicion['alcance'], subcomiteId: string | null) {
    if (!subcomiteId) return
    if (alcance !== 'centro') throw new SubcomiteSoloPresidencia()
    if (!await this.repo.catalogoValido(subcomiteId, 'subcommittee')) throw new CatalogoInvalido()
  }

  async crear(datos: DatosCargo & DocumentoEntrante & CuentaEntrante, actorId: string, scope: StakeScope) {
    const { dni, tipoDocumento, bancoId, cuentaBancaria, ...cargo } = datos
    const protegidos = await this.validar(cargo, { dni, tipoDocumento }, { bancoId, cuentaBancaria }, scope)
    return this.repo.crear(cargo, actorId, protegidos.documento, protegidos.cuenta)
  }

  async editar(id: string, cambios: Partial<DatosCargo> & DocumentoEntrante & CuentaEntrante,
    actorId: string, scope: StakeScope) {
    const actual = await this.repo.cargo(id, scope)
    if (!actual) throw new CargoNoEncontrado()
    if (!canWriteStake(scope, actual.estacaId)) throw new AccessDeniedError()
    const datos: DatosCargo = {
      personaId: cambios.personaId ?? actual.personaId,
      positionId: cambios.positionId ?? actual.positionId,
      estacaId: cambios.estacaId !== undefined ? cambios.estacaId : actual.estacaId,
      barrioId: cambios.barrioId !== undefined ? cambios.barrioId : actual.barrioId,
      subcomiteId: cambios.subcomiteId !== undefined ? cambios.subcomiteId : actual.subcomiteId,
      iniciaEn: cambios.iniciaEn !== undefined ? cambios.iniciaEn : actual.iniciaEn,
      terminaEn: cambios.terminaEn !== undefined ? cambios.terminaEn : actual.terminaEn,
      activo: cambios.activo ?? actual.activo
    }
    const protegidos = await this.validar(datos, { dni: cambios.dni, tipoDocumento: cambios.tipoDocumento },
      { bancoId: cambios.bancoId, cuentaBancaria: cambios.cuentaBancaria }, scope)
    const resultado = await this.repo.editar(id, datos, scope, actorId, protegidos.documento, protegidos.cuenta)
    if (!resultado) throw new CargoNoEncontrado()
    return resultado
  }

  async desactivar(id: string, actorId: string, scope: StakeScope) {
    const actual = await this.repo.cargo(id, scope)
    if (!actual) throw new CargoNoEncontrado()
    const hoy = new Date().toISOString().slice(0, 10)
    const terminaEn = actual.terminaEn && actual.terminaEn < hoy ? actual.terminaEn :
      actual.iniciaEn && actual.iniciaEn > hoy ? actual.iniciaEn : hoy
    return this.editar(id, { activo: false, terminaEn }, actorId, scope)
  }

  // Entrega el número completo de la cuenta; exige motivo, deja rastro y limita las consultas por hora.
  async revelarCuenta(id: string, motivo: string, ip: string, actor: AuthUser, scope: StakeScope) {
    const cargo = await this.repo.cargo(id, scope)
    if (!cargo) throw new CargoNoEncontrado()
    const cuenta = await this.repo.cuentaSellada(cargo.personaId)
    if (!cuenta) throw new CuentaNoRegistrada()
    const desde = new Date(Date.now() - 60 * 60 * 1000)
    const previas = await this.auditoria.listar({
      actorId: actor.id, accion: 'persona.cuenta.revelada', desde, page: 1, limit: 1
    })
    if (previas.total >= MAX_REVELACIONES_POR_HORA) throw new LimiteRevelacionesAlcanzado()
    await this.auditoria.recordOrFail({
      actorUserId: actor.id, action: 'persona.cuenta.revelada', entity: 'persona', entityId: cargo.personaId,
      metadata: { motivo }, ip
    })
    return { banco: cuenta.banco, cuenta: this.secretos.open(cuenta.sellada) }
  }

  // Valida territorio, subcomité, documento y cuenta; devuelve lo sensible ya protegido si se envió.
  private async validar(datos: DatosCargo, documento: DocumentoEntrante, cuenta: CuentaEntrante, scope: StakeScope):
    Promise<{ documento?: DocumentoPersona; cuenta?: CuentaPersona }> {
    const [persona, posicion] = await Promise.all([
      this.repo.persona(datos.personaId, scope), this.repo.posicion(datos.positionId)
    ])
    if (!persona || !posicion) throw new CargoNoEncontrado()
    if (!canWriteStake(scope, datos.estacaId)) throw new AccessDeniedError()
    if (!persona.activo || (datos.iniciaEn && datos.terminaEn && datos.iniciaEn > datos.terminaEn)) {
      throw new CargoTerritorioInvalido()
    }
    if (posicion.alcance === 'centro') {
      if (datos.estacaId || datos.barrioId) throw new CargoTerritorioInvalido()
    } else if (datos.estacaId !== persona.estacaId) throw new CargoTerritorioInvalido()
    if (posicion.alcance === 'barrio') {
      if (!datos.estacaId || !datos.barrioId ||
        !await this.repo.barrioValido(datos.barrioId, datos.estacaId)) throw new CargoTerritorioInvalido()
    } else if (datos.barrioId) throw new CargoTerritorioInvalido()

    const esPresidencia = posicion.alcance === 'centro' && datos.activo
    if (datos.subcomiteId) {
      if (posicion.alcance !== 'centro') throw new CuentaNoPermitida()
      if (!await this.repo.catalogoValido(datos.subcomiteId, 'subcommittee')) throw new CatalogoInvalido()
    }
    return {
      documento: await this.protegerDocumento(documento, esPresidencia, persona.tieneDocumento),
      cuenta: await this.protegerCuenta(cuenta, esPresidencia)
    }
  }

  private async protegerDocumento(entrante: DocumentoEntrante, esPresidencia: boolean, yaTiene: boolean):
    Promise<DocumentoPersona | undefined> {
    if (entrante.dni && !esPresidencia) throw new DocumentoNoPermitido()
    if (esPresidencia && !entrante.dni && !yaTiene) throw new DocumentoRequerido()
    if (!entrante.dni) return undefined
    const tipo = entrante.tipoDocumento ?? 'DNI'
    return { tipoDocumento: tipo, cifrado: this.dni.encrypt(entrante.dni, tipo),
      indice: this.dni.blindIndex(entrante.dni, tipo) }
  }

  private async protegerCuenta(entrante: CuentaEntrante, esPresidencia: boolean): Promise<CuentaPersona | undefined> {
    if (!entrante.cuentaBancaria || !entrante.bancoId) return undefined
    if (!esPresidencia) throw new CuentaNoPermitida()
    if (!await this.repo.catalogoValido(entrante.bancoId, 'bank')) throw new CatalogoInvalido()
    return { bancoId: entrante.bancoId, sellada: this.secretos.seal(entrante.cuentaBancaria),
      ultimos4: entrante.cuentaBancaria.slice(-4) }
  }
}
