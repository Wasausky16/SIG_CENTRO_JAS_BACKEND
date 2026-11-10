import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { ESTADOS_SOLICITUD } from '../domain/solicitud-presupuesto'

const uuid = z.uuid()
const fecha = z.iso.date()
const importe = z.string().regex(/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
const texto = (max: number) => z.string().trim().min(1).max(max)
const estado = z.enum(ESTADOS_SOLICITUD)

const datos = z.strictObject({
  estacaId: uuid.nullable().default(null),
  actividadId: uuid.nullable().default(null),
  depositoAFavorDe: texto(200),
  cargo: texto(120),
  organizadoPor: texto(200),
  fechaActividad: fecha,
  proposito: texto(500),
  lugar: texto(300),
  participan: texto(300),
  cantidadParticipantes: z.number().int().min(0).max(100000),
  items: z.array(z.strictObject({ descripcion: texto(300), monto: importe })).min(1).max(50),
  liderOrganizacion: texto(200),
  presidencia: texto(200),
  responsableComprobantes: texto(200)
})
const rendicion = z.strictObject({
  numeroComprobante: z.string().trim().min(1).max(200).nullable().default(null),
  notasAuditoria: z.string().trim().min(1).max(2000).nullable().default(null)
})
const respuesta = z.object({
  id: uuid, codigo: z.string(), estacaId: uuid.nullable(), actividadId: uuid.nullable(),
  depositoAFavorDe: z.string(), cargo: z.string(), organizadoPor: z.string(), fechaActividad: fecha,
  proposito: z.string(), lugar: z.string(), participan: z.string(), cantidadParticipantes: z.number().int(),
  items: z.array(z.object({ id: uuid, descripcion: z.string(), monto: z.string() })),
  total: z.string(), moneda: z.literal('PEN'), liderOrganizacion: z.string(), presidencia: z.string(),
  responsableComprobantes: z.string(), estado, numeroComprobante: z.string().nullable(),
  fechaDesembolso: fecha.nullable(), fechaReporte: fecha.nullable(), notasAuditoria: z.string().nullable(),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})

export class SolicitudIdDto extends createZodDto(z.object({ id: uuid })) {}
export class DatosSolicitudDto extends createZodDto(datos) {}
export class RendicionSolicitudDto extends createZodDto(rendicion) {}
export class ListarSolicitudesDto extends createZodDto(z.object({
  estacaId: uuid.optional(), estado: estado.optional(), q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class SolicitudPresupuestoDto extends createZodDto(respuesta) {}
export class ListaSolicitudesDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
