import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const fechaHora = z.iso.datetime({ offset: true })
const estado = z.enum(['Pendiente', 'En Progreso', 'Reportado', 'Cumplido', 'Cancelado'])
// Por edición solo se puede pasar a estos: reportar y verificar tienen su propia acción (con permisos y auditoría).
const estadoEditable = z.enum(['Pendiente', 'En Progreso', 'Cancelado'])
const datos = z.strictObject({
  titulo: z.string().trim().min(1).max(200), iniciaEn: fechaHora,
  tipoId: uuid.nullable().optional(), estacaId: uuid.nullable().optional(),
  lugar: z.string().trim().max(300).nullable().optional(),
  liderId: uuid.nullable().optional(), resumen: z.string().trim().max(10000).nullable().optional(),
  proximaEl: z.iso.date().nullable().optional()
})
const acuerdoDatos = z.strictObject({
  texto: z.string().trim().min(1).max(5000), responsableId: uuid,
  plazo: z.iso.date().nullable().optional(), estado: estadoEditable.optional()
})
export class ReunionIdDto extends createZodDto(z.object({ id: uuid })) {}
export class AcuerdoIdDto extends createZodDto(z.object({ id: uuid, acuerdoId: uuid })) {}
export class CrearReunionDto extends createZodDto(datos) {}
export class EditarReunionDto extends createZodDto(datos.partial().refine((v) => Object.keys(v).length > 0)) {}
export class ListarReunionesDto extends createZodDto(z.object({
  estacaId: uuid.optional(), desde: fechaHora.optional(), hasta: fechaHora.optional(),
  q: z.string().trim().min(1).max(120).optional(), tipoId: uuid.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).refine((v) => !v.desde || !v.hasta || v.hasta >= v.desde)) {}
export class AsistentesDto extends createZodDto(z.array(uuid).max(500).refine((v) =>
  new Set(v).size === v.length, 'Las personas no deben repetirse')) {}
export class ReportarAcuerdoDto extends createZodDto(z.strictObject({ nota: z.string().trim().max(1000).nullable().optional() })) {}
export class RechazarReporteDto extends createZodDto(z.strictObject({ motivo: z.string().trim().min(3).max(1000) })) {}
export class CrearAcuerdoDto extends createZodDto(acuerdoDatos) {}
export class EditarAcuerdoDto extends createZodDto(acuerdoDatos.partial().refine((v) =>
  Object.keys(v).length > 0)) {}
const respuesta = z.object({ id: uuid, titulo: z.string(), iniciaEn: z.iso.datetime(),
  tipoId: uuid.nullable(), estacaId: uuid.nullable(), lugar: z.string().nullable(),
  liderId: uuid.nullable(), resumen: z.string().nullable(), proximaEl: z.iso.date().nullable(),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime() })
const acuerdo = z.object({ id: uuid, reunionId: uuid, texto: z.string(),
  responsableId: uuid.nullable(), plazo: z.iso.date().nullable(), estado,
  tareaId: uuid.nullable(), reportadoEn: z.iso.datetime().nullable(), notaReporte: z.string().nullable(),
  verificadoEn: z.iso.datetime().nullable(), creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime() })
export class ReunionRespuestaDto extends createZodDto(respuesta) {}
export class ReunionDetalleDto extends createZodDto(respuesta.extend({
  asistentes: z.array(uuid), acuerdos: z.array(acuerdo)
})) {}
export class ListaReunionesDto extends createZodDto(z.object({
  items: z.array(respuesta.extend({ asistentes: z.array(uuid), acuerdos: z.array(acuerdo) })), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
export class AcuerdoRespuestaDto extends createZodDto(acuerdo) {}
export class ListaAcuerdosDto extends createZodDto(z.array(acuerdo)) {}
export class TareaCreadaDto extends createZodDto(z.object({ tareaId: uuid })) {}
