import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const precio = z.string().regex(/^(?:0|[1-9]\d{0,9})(?:\.\d{1,2})?$/)
const cotizacion = z.strictObject({
  servicio: z.string().trim().min(1).max(300), precio,
  unidad: z.string().trim().min(1).max(100)
})
const datos = z.strictObject({
  nombre: z.string().trim().min(1).max(300), contacto: z.string().trim().min(1).max(300),
  telefono: z.string().trim().min(1).max(50), correo: z.email().nullable().optional(),
  categoriaId: uuid.nullable().optional(), direccion: z.string().trim().max(500).nullable().optional(),
  ruc: z.string().trim().max(30).nullable().optional(),
  calificacion: z.number().int().min(1).max(5).optional(),
  notas: z.string().trim().max(3000).nullable().optional()
})
const respuesta = z.object({
  id: uuid, nombre: z.string(), contacto: z.string(), telefono: z.string(),
  correo: z.string().nullable(), categoriaId: uuid.nullable(), direccion: z.string().nullable(),
  ruc: z.string().nullable(), calificacion: z.number().int(), notas: z.string().nullable(),
  cotizaciones: z.array(cotizacion.extend({ id: uuid })),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})
export class ProveedorIdDto extends createZodDto(z.object({ id: uuid })) {}
export class ListarProveedoresDto extends createZodDto(z.object({
  q: z.string().trim().min(1).max(120).optional(), categoriaId: z.uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class CrearProveedorDto extends createZodDto(datos) {}
export class EditarProveedorDto extends createZodDto(datos.partial().refine(
  (v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')) {}
export class CotizacionesDto extends createZodDto(z.array(cotizacion).max(500)) {}
export class ProveedorDto extends createZodDto(respuesta) {}
export class ListaProveedoresDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
