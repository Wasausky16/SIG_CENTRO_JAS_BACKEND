import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Cargo, PerfilParticipante, PerfilVoluntario, Persona, VoluntarioConActividad } from '../../domain/persona'

export interface FiltroPersonas {
  qNombre?: string
  // Índices ciegos candidatos (un texto puede ser DNI, CE o pasaporte).
  qIndices?: string[]
  estacaId?: string
  barrioId?: string
  perfil?: 'participante' | 'voluntario' | 'lider'
  // Estado del perfil indicado en `perfil` (participante o voluntario).
  estado?: string
  miembro?: boolean
  // Solo voluntarios: área del catálogo.
  areaId?: string
  activo?: boolean
  personId?: string
  page: number
  limit: number
}
// El documento no se gestiona desde el padrón: solo lo escribe el módulo de Presidencia.
type SinDocumento = Omit<Persona, 'tipoDocumento' | 'dniCifrado' | 'dniIndice'>
export type NuevaPersona = Omit<SinDocumento, 'id' | 'activo' | 'creadoEn' | 'actualizadoEn'> & { creadoPor: string }
export type CambiosPersona = Partial<Omit<NuevaPersona, 'creadoPor'>> & { activo?: boolean }

export interface PosibleDuplicado { id: string; nombreCompleto: string }
export interface DatosDuplicado { nombreCompleto: string; fechaNacimiento: string | null; telefono: string | null }

export interface ResumenPerfiles {
  participante: PerfilParticipante | null
  voluntario: VoluntarioConActividad | null
  // Sesiones a las que asistió (presente o tarde).
  asistencias: number
}

export abstract class PersonaRepository {
  abstract listar(filtro: FiltroPersonas, scope: StakeScope): Promise<{ items: Persona[]; total: number }>
  abstract resumenPerfiles(ids: string[]): Promise<Map<string, ResumenPerfiles>>
  abstract buscar(id: string, scope: StakeScope): Promise<Persona | null>
  // Personas del alcance con el mismo nombre y fecha de nacimiento, o el mismo celular: aviso, no bloqueo.
  abstract buscarPosiblesDuplicados(datos: DatosDuplicado, scope: StakeScope): Promise<PosibleDuplicado[]>
  abstract personaDeUsuario(usuarioId: string): Promise<string | null>
  abstract estacaActiva(id: string): Promise<boolean>
  abstract barrioValido(id: string, estacaId: string): Promise<boolean>
  abstract areaValida(id: string): Promise<boolean>
  abstract cargoValido(id: string): Promise<boolean>
  abstract crear(datos: NuevaPersona): Promise<Persona>
  abstract editar(id: string, cambios: CambiosPersona, scope: StakeScope): Promise<Persona | null>
  abstract participante(id: string): Promise<PerfilParticipante | null>
  abstract guardarParticipante(id: string, datos: PerfilParticipante): Promise<PerfilParticipante>
  abstract quitarParticipante(id: string): Promise<void>
  abstract voluntario(id: string): Promise<VoluntarioConActividad | null>
  // `reactivadoEn` reinicia el plazo de inactividad (fecha de hoy cuando alguien pasa a Activo a mano).
  abstract guardarVoluntario(id: string, datos: PerfilVoluntario, reactivadoEn?: string): Promise<VoluntarioConActividad>
  abstract cargos(id: string): Promise<Cargo[]>
}
