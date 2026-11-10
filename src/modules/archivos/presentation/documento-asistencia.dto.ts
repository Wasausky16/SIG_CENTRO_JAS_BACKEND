import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const respuesta = z.object({
  id: uuid, actividadId: uuid, actividadCodigo: z.string(), actividadTitulo: z.string(),
  fechaActividad: z.iso.date().nullable(), nombreArchivo: z.string(),
  tipoArchivo: z.enum(['pdf', 'excel', 'imagen']), tamanoBytes: z.number().int(),
  totalAsistentesReportados: z.number().int(), observaciones: z.string().nullable(),
  subidoPor: z.string().nullable(), subidoEn: z.iso.datetime()
})

export class DocumentoIdDto extends createZodDto(z.object({ id: uuid })) {}
// Los datos del documento viajan en la query porque el cuerpo es un único campo binario.
export class SubirDocumentoDto extends createZodDto(z.strictObject({
  actividadId: uuid,
  totalAsistentes: z.coerce.number().int().min(0).max(100000),
  observaciones: z.string().trim().min(1).max(500).optional()
})) {}
export class EditarDocumentoDto extends createZodDto(z.strictObject({
  totalAsistentesReportados: z.number().int().min(0).max(100000).optional(),
  observaciones: z.string().trim().min(1).max(500).nullable().optional()
}).refine((v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')) {}
export class ListarDocumentosDto extends createZodDto(z.object({
  actividadId: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class DocumentoAsistenciaDto extends createZodDto(respuesta) {}
export class ListaDocumentosDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
