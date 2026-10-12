import { Injectable } from '@nestjs/common'
import { AccessDeniedError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { CargoNoEncontrado, CargoTerritorioInvalido } from '../domain/comite'
import { ComiteRepository, type DatosCargo, type FiltroComite } from './ports/comite.repository'

@Injectable()
export class GestionarComite {
  constructor(private readonly repo: ComiteRepository) {}

  async listar(filtro: FiltroComite, scope: StakeScope) {
    const resultado = await this.repo.listar(filtro, scope)
    return { ...resultado, page: filtro.page, limit: filtro.limit }
  }

  posiciones() { return this.repo.posiciones() }

  async crear(datos: DatosCargo, actorId: string, scope: StakeScope) {
    await this.validar(datos, scope)
    return this.repo.crear(datos, actorId)
  }

  async editar(id: string, cambios: Partial<DatosCargo>, actorId: string, scope: StakeScope) {
    const actual = await this.repo.cargo(id, scope)
    if (!actual) throw new CargoNoEncontrado()
    if (!canWriteStake(scope, actual.estacaId)) throw new AccessDeniedError()
    const datos: DatosCargo = {
      personaId: cambios.personaId ?? actual.personaId,
      positionId: cambios.positionId ?? actual.positionId,
      estacaId: cambios.estacaId !== undefined ? cambios.estacaId : actual.estacaId,
      barrioId: cambios.barrioId !== undefined ? cambios.barrioId : actual.barrioId,
      iniciaEn: cambios.iniciaEn !== undefined ? cambios.iniciaEn : actual.iniciaEn,
      terminaEn: cambios.terminaEn !== undefined ? cambios.terminaEn : actual.terminaEn,
      activo: cambios.activo ?? actual.activo
    }
    await this.validar(datos, scope)
    const resultado = await this.repo.editar(id, datos, scope, actorId)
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

  private async validar(datos: DatosCargo, scope: StakeScope) {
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
  }
}
