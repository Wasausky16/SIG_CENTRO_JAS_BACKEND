import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Acuerdo, EstadoAcuerdo, Reunion } from '../../domain/reunion'

export interface DatosReunion {
  titulo: string; iniciaEn: Date; tipoId?: string | null; estacaId?: string | null
  lugar?: string | null; liderId?: string | null; resumen?: string | null; proximaEl?: string | null
}
export interface DatosAcuerdo {
  texto: string; responsableId: string; plazo?: string | null; estado?: EstadoAcuerdo
}
export interface FiltroReuniones {
  estacaId?: string; desde?: Date; hasta?: Date; q?: string; tipoId?: string; page: number; limit: number
}
export abstract class ReunionRepository {
  abstract listar(filtro: FiltroReuniones, scope: StakeScope): Promise<{ items: Reunion[]; total: number }>
  abstract buscar(id: string, scope: StakeScope): Promise<Reunion | null>
  abstract crear(datos: DatosReunion, actorId: string): Promise<Reunion>
  abstract editar(id: string, datos: Partial<DatosReunion>, scope: StakeScope): Promise<Reunion | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
  abstract asistentes(id: string): Promise<string[]>
  /** Asistentes y acuerdos de varias reuniones ya autorizadas, en dos consultas (evita N+1). */
  abstract asistentesDe(ids: string[]): Promise<Map<string, string[]>>
  abstract acuerdosDe(ids: string[]): Promise<Map<string, Acuerdo[]>>
  abstract reemplazarAsistentes(id: string, personas: string[], scope: StakeScope): Promise<boolean>
  abstract acuerdos(id: string, scope: StakeScope): Promise<Acuerdo[]>
  abstract buscarAcuerdo(id: string, acuerdoId: string, scope: StakeScope): Promise<Acuerdo | null>
  abstract crearAcuerdo(id: string, datos: DatosAcuerdo, scope: StakeScope): Promise<Acuerdo | null>
  abstract editarAcuerdo(id: string, acuerdoId: string, datos: Partial<DatosAcuerdo>,
    scope: StakeScope): Promise<Acuerdo | null>
  abstract personaDeUsuario(usuarioId: string): Promise<string | null>
  // Las tres transiciones son atómicas: cambian el estado solo si sigue siendo el esperado y devuelven null si otra
  // persona ya lo cambió (dos clics o dos personas a la vez no pueden pisarse).
  abstract reportarAcuerdo(id: string, acuerdoId: string, usuarioId: string, nota: string | null,
    ahora: Date): Promise<Acuerdo | null>
  abstract verificarAcuerdo(id: string, acuerdoId: string, usuarioId: string, ahora: Date): Promise<Acuerdo | null>
  abstract rechazarReporte(id: string, acuerdoId: string): Promise<Acuerdo | null>
  abstract crearTareaDeAcuerdo(id: string, acuerdoId: string, actorId: string,
    scope: StakeScope): Promise<{ tareaId: string } | 'vinculado' | null>
  // Las reuniones son solo del comité: cada persona debe estar activa, tener un cargo activo de Centro
  // (Presidencia) y, si la reunión es de una Estaca, pertenecer a ella.
  abstract integrantesValidos(ids: string[], estacaId: string | null): Promise<boolean>
  abstract tipoValido(id: string): Promise<boolean>
  abstract estacaValida(id: string): Promise<boolean>
}
