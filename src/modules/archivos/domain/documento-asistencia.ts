import type { ExtensionArchivo } from './archivo'
import { detectarTipoFoto } from './foto'

export const MAX_DOCUMENTO_BYTES = 8 * 1024 * 1024

export type CategoriaDocumento = 'pdf' | 'excel' | 'imagen'

export interface DocumentoAsistencia {
  id: string
  actividadId: string
  actividadCodigo: string
  actividadTitulo: string
  fechaActividad: string | null
  nombreArchivo: string
  tipoArchivo: CategoriaDocumento
  tamanoBytes: number
  totalAsistentesReportados: number
  observaciones: string | null
  subidoPor: string | null
  subidoEn: Date
}

// El documento guardado trae además lo que solo necesita el servidor.
export interface DocumentoGuardado extends DocumentoAsistencia {
  clave: string
  mime: string
  estacaId: string | null
}

export interface DocumentoDetectado {
  extension: ExtensionArchivo
  mime: string
  categoria: CategoriaDocumento
}

const EXTENSION_FOTO = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as const

const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

// El tipo se decide por el contenido (firma del archivo), nunca por el nombre ni el tipo que declara el cliente.
export function detectarDocumento(datos: Buffer): DocumentoDetectado | null {
  if (datos.subarray(0, 5).toString('latin1') === '%PDF-') {
    return { extension: 'pdf', mime: 'application/pdf', categoria: 'pdf' }
  }
  if (datos.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04])) && datos.includes('xl/workbook.xml')) {
    return { extension: 'xlsx', mime: XLSX_MIME, categoria: 'excel' }
  }
  if (datos.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))) {
    return { extension: 'xls', mime: 'application/vnd.ms-excel', categoria: 'excel' }
  }
  const foto = detectarTipoFoto(datos)
  return foto ? { extension: EXTENSION_FOTO[foto], mime: foto, categoria: 'imagen' } : null
}
