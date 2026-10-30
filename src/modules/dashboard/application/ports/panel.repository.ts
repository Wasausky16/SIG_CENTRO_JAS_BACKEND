import type { StakeScope } from '../../../auth/domain/auth.domain'

export interface ResumenPanel {
  personas: { total: number; participantesActivos: number; voluntariosActivos: number }
  actividades: {
    total: number
    enCurso: number
    proximas: number
    porEstado: { estado: string; total: number }[]
    siguientes: { id: string; codigo: string; titulo: string; fecha: string | null; estado: string }[]
  }
  asistencia: { registros: number; presentes: number; porEstado: { estado: string; total: number }[] }
  // Asistencia de los participantes agrupada por la Estaca a la que pertenecen (todas las Estacas del alcance).
  asistenciaPorEstaca: AsistenciaEstaca[]
  finanzas: {
    ingresos: string
    egresos: string
    balance: string
    mensual: { mes: string; ingresos: string; egresos: string }[]
  } | null
}

export interface AsistenciaEstaca {
  estacaId: string
  estaca: string
  // Registros de asistencia, los que cuentan como asistencia real (presente o tarde) y los que confirmaron.
  registros: number
  presentes: number
  confirmaron: number
  // Presentes sobre registros, en porcentaje entero (0 si no hay registros).
  porcentaje: number
}

export interface FilaMatriz {
  id: string
  codigo: string
  titulo: string
  fecha: string | null
  estado: string
  presupuestoEstimado: string
  gastado: string
  asistentesMeta: number
  asistentesReales: number
}

export interface TotalesMatriz {
  presupuesto: string
  gastado: string
  asistentesMeta: number
  asistentesReales: number
}

export abstract class PanelRepository {
  abstract resumen(scope: StakeScope, conFinanzas: boolean, hoy: string): Promise<ResumenPanel>
  abstract matriz(scope: StakeScope, page: number, limit: number):
    Promise<{ items: FilaMatriz[]; total: number; totales: TotalesMatriz }>
  abstract matrizCompleta(scope: StakeScope): Promise<FilaMatriz[]>
}
