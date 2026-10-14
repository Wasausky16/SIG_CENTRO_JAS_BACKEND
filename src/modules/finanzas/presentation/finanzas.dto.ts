import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const fecha = z.iso.date()
const importe = z.string().regex(/^(?!0(?:\.0{1,2})?$)(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
const tipo = z.enum(['Ingreso', 'Egreso'])
const metodoPago = z.enum(['Transferencia Bancaria', 'Billetera Digital', 'Efectivo', 'Tarjeta'])
const datos = z.strictObject({
  tipo, categoriaId: uuid.nullable().optional(), importe, fecha,
  descripcion: z.string().trim().min(1).max(2000), actividadId: uuid.nullable().optional(),
  estacaId: uuid.nullable().optional(), metodoPago,
  comprobante: z.string().trim().max(200).nullable().optional()
})
const filtro = z.object({
  estacaId: uuid.optional(), tipo: tipo.optional(), desde: fecha.optional(), hasta: fecha.optional(),
  q: z.string().trim().min(1).max(120).optional(), categoriaId: uuid.optional(), actividadId: uuid.optional()
}).refine((v) => !v.desde || !v.hasta || v.hasta >= v.desde,
  'La fecha final debe ser posterior o igual a la inicial')
const respuesta = z.object({
  id: uuid, tipo, categoriaId: uuid.nullable(), importe: z.string(), fecha,
  descripcion: z.string(), actividadId: uuid.nullable(), estacaId: uuid.nullable(),
  metodoPago, comprobante: z.string().nullable(), moneda: z.literal('PEN'),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})
export class TransaccionIdDto extends createZodDto(z.object({ id: uuid })) {}
export class CrearTransaccionDto extends createZodDto(datos) {}
export class EditarTransaccionDto extends createZodDto(datos.partial().refine(
  (v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')) {}
export class ListarTransaccionesDto extends createZodDto(filtro.safeExtend({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class FiltroFinanzasDto extends createZodDto(filtro) {}
export class TransaccionDto extends createZodDto(respuesta) {}
export class ListaTransaccionesDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
export class ResumenFinancieroDto extends createZodDto(z.object({
  ingresos: z.string(), egresos: z.string(), balance: z.string(),
  asistentes: z.number().int(), costoPorAsistente: z.string().nullable(), moneda: z.literal('PEN')
})) {}
