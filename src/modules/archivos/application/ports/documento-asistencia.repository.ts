import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { DocumentoAsistencia, DocumentoGuardado } from '../../domain/documento-asistencia'

export interface DatosDocumento {
  actividadId: string
  clave: string
  nombreArchivo: string
  mime: string
  tamanoBytes: number
  totalAsistentesReportados: number
  observaciones: string | null
}
export interface CambiosDocumento {
  totalAsistentesReportados?: number
  observaciones?: string | null
}
export interface FiltroDocumentos {
  actividadId?: string
  page: number
  limit: number
}

export abstract class DocumentoAsistenciaRepository {
  abstract listar(filtro: FiltroDocumentos, scope: StakeScope): Promise<{ items: DocumentoAsistencia[]; total: number }>
  abstract buscar(id: string, scope: StakeScope): Promise<DocumentoGuardado | null>
  abstract estacaDeActividad(actividadId: string, scope: StakeScope): Promise<{ estacaId: string | null } | null>
  abstract crear(datos: DatosDocumento, actorId: string): Promise<DocumentoAsistencia>
  abstract actualizar(id: string, cambios: CambiosDocumento, scope: StakeScope): Promise<DocumentoAsistencia | null>
  abstract eliminar(id: string, scope: StakeScope): Promise<boolean>
}
