import { canReadStake, type StakeScope } from '../../src/modules/auth/domain/auth.domain'
import {
  type CambiosPersona, type DatosDuplicado, type FiltroPersonas, type NuevaPersona, PersonaRepository
} from '../../src/modules/personas/application/ports/persona.repository'
import { type Cargo, type PerfilParticipante, type PerfilVoluntario, type Persona, type VoluntarioConActividad } from '../../src/modules/personas/domain/persona'

export class PersonasEnMemoria extends PersonaRepository {
  readonly datos: Persona[] = []
  readonly estacas = new Set<string>()
  readonly barrios = new Map<string, string>()
  readonly areas = new Set<string>()
  readonly posiciones = new Set<string>()
  readonly cuentas = new Map<string, string>()
  readonly participantes = new Map<string, PerfilParticipante>()
  readonly voluntarios = new Map<string, VoluntarioConActividad>()
  readonly reactivaciones = new Map<string, string>()
  readonly asignaciones = new Map<string, Cargo[]>()
  readonly asistencias = new Map<string, number>()

  async listar(f: FiltroPersonas, scope: StakeScope) {
    const datos = this.datos.filter((p) => canReadStake(scope, p.estacaId) &&
      (!f.personId || p.id === f.personId) && (!f.estacaId || p.estacaId === f.estacaId) &&
      (!f.barrioId || p.barrioId === f.barrioId) &&
      (f.activo === undefined || p.activo === f.activo) &&
      (!f.qIndices?.length || (p.dniIndice !== null && f.qIndices.includes(p.dniIndice))) &&
      (!f.qNombre || p.nombreCompleto.toLowerCase().includes(f.qNombre.toLowerCase())) &&
      (!f.perfil || (f.perfil === 'participante' ? this.participantes.has(p.id) &&
        (f.miembro === undefined || this.participantes.get(p.id)?.esMiembro === f.miembro) :
        f.perfil === 'voluntario' ? this.voluntarios.has(p.id) &&
          (!f.estado || this.voluntarios.get(p.id)?.estado === f.estado) &&
          (!f.areaId || this.voluntarios.get(p.id)?.areaId === f.areaId) :
          Boolean(this.asignaciones.get(p.id)?.length))))
      .sort((a, b) => a.nombreCompleto.localeCompare(b.nombreCompleto))
    return { items: datos.slice((f.page - 1) * f.limit, f.page * f.limit), total: datos.length }
  }
  async resumenPerfiles(ids: string[]) {
    return new Map(ids.map((id) => [id, { participante: this.participantes.get(id) ?? null,
      voluntario: this.voluntarios.get(id) ?? null, asistencias: this.asistencias.get(id) ?? 0 }]))
  }
  async buscar(id: string, scope: StakeScope) {
    return this.datos.find((p) => p.id === id && canReadStake(scope, p.estacaId)) ?? null
  }
  async buscarPosiblesDuplicados(d: DatosDuplicado, scope: StakeScope) {
    return this.datos.filter((p) => canReadStake(scope, p.estacaId) &&
      ((d.fechaNacimiento && p.fechaNacimiento === d.fechaNacimiento &&
        p.nombreCompleto.trim().toLowerCase() === d.nombreCompleto.trim().toLowerCase()) ||
        (d.telefono && p.telefono === d.telefono)))
      .map((p) => ({ id: p.id, nombreCompleto: p.nombreCompleto }))
  }
  async personaDeUsuario(usuarioId: string) { return this.cuentas.get(usuarioId) ?? null }
  async estacaActiva(id: string) { return this.estacas.has(id) }
  async barrioValido(id: string, estacaId: string) { return this.barrios.get(id) === estacaId }
  async areaValida(id: string) { return this.areas.has(id) }
  async cargoValido(id: string) { return this.posiciones.has(id) }
  async crear(datos: NuevaPersona) {
    const now = new Date()
    const persona: Persona = { ...datos, tipoDocumento: null, dniCifrado: null, dniIndice: null, id: crypto.randomUUID(), activo: true,
      creadoEn: now, actualizadoEn: now }
    this.datos.push(persona)
    return persona
  }
  async editar(id: string, cambios: CambiosPersona, scope: StakeScope) {
    const persona = await this.buscar(id, scope)
    if (!persona) return null
    Object.assign(persona, cambios, { actualizadoEn: new Date() })
    return persona
  }
  async participante(id: string) { return this.participantes.get(id) ?? null }
  async guardarParticipante(id: string, datos: PerfilParticipante) {
    this.participantes.set(id, datos)
    return datos
  }
  async quitarParticipante(id: string) { this.participantes.delete(id) }
  async voluntario(id: string) { return this.voluntarios.get(id) ?? null }
  async guardarVoluntario(id: string, datos: PerfilVoluntario, reactivadoEn?: string) {
    if (reactivadoEn) this.reactivaciones.set(id, reactivadoEn)
    const guardado = { ...datos, ultimaActividadEn: reactivadoEn ?? datos.ingresoEn }
    this.voluntarios.set(id, guardado)
    return guardado
  }
  async cargos(id: string) { return this.asignaciones.get(id) ?? [] }
}
