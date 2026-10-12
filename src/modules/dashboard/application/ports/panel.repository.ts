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
  finanzas: {
    ingresos: string
    egresos: string
    balance: string
    mensual: { mes: string; ingresos: string; egresos: string }[]
  } | null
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
