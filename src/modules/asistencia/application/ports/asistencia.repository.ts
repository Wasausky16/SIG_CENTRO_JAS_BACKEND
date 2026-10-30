import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { AsistenciaGuardada, ListadoSesion, RegistroAsistencia, ReporteAsistencia, TipoListado } from '../../domain/asistencia'

export abstract class AsistenciaRepository {
  abstract actividad(id: string, scope: StakeScope): Promise<{ estacaId: string | null } | null>
  abstract personaVisible(id: string, scope: StakeScope): Promise<boolean>
  abstract personaDeUsuario(usuarioId: string): Promise<string | null>
  abstract reemplazar(actividadId: string, fecha: string, registros: RegistroAsistencia[],
    actorId: string, scope: StakeScope): Promise<boolean>
  abstract sesion(actividadId: string, fecha: string, scope: StakeScope): Promise<AsistenciaGuardada[]>
  abstract listado(actividadId: string, fecha: string, tipo: TipoListado, scope: StakeScope): Promise<ListadoSesion>
  abstract generarReporte(actividadId: string, fecha: string, notas: string | null,
    actorId: string, scope: StakeScope): Promise<ReporteAsistencia | null>
  abstract reportes(filtro: { actividadId?: string; page: number; limit: number }, scope: StakeScope):
    Promise<{ items: ReporteAsistencia[]; total: number }>
  abstract historial(personaId: string, scope: StakeScope): Promise<{
    items: { actividadId: string; fecha: string; estado: string; barrioId: string | null }[]
    total: number
    presentes: number
  }>
}
