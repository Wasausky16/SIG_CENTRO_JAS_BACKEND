import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const fecha = z.iso.date()
const decimal = z.string().regex(/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/)
const estado = z.enum(['Planificada', 'En Curso', 'Finalizada', 'Cancelada'])
const datos = z.strictObject({
  titulo: z.string().trim().min(1).max(200),
  descripcion: z.string().trim().max(5000).nullable().optional(),
  tipoId: uuid.nullable().optional(), estacaId: uuid.nullable().optional(),
  inicio: fecha.nullable().optional(), fin: fecha.nullable().optional(),
  lugar: z.string().trim().max(300).nullable().optional(),
  coordinadorUsuarioId: uuid.nullable().optional(),
  presupuestoEstimado: decimal.nullable().optional(),
  beneficiariosObjetivo: z.number().int().min(0).nullable().optional(),
  objetivos: z.array(z.string().trim().min(1).max(500)).max(50).nullable().optional()
})
export const crearActividadSchema = datos.refine((v) => !v.inicio || !v.fin || v.fin >= v.inicio,
  'La fecha final debe ser posterior o igual a la inicial')
export const editarActividadSchema = datos.partial().refine((v) => Object.keys(v).length > 0,
  'Se requiere al menos un cambio')
export const listarActividadesSchema = z.object({
  estacaId: uuid.optional(), estado: estado.optional(), desde: fecha.optional(), hasta: fecha.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).refine((v) => !v.desde || !v.hasta || v.hasta >= v.desde,
  'La fecha final debe ser posterior o igual a la inicial')
const asignacion = z.strictObject({ personaId: uuid, rol: z.string().trim().min(1).max(120).nullable().optional() })
const checklist = z.strictObject({
  etiqueta: z.string().trim().min(1).max(300), completado: z.boolean().default(false),
  posicion: z.number().int().min(0)
})
export const asignacionesSchema = z.array(asignacion).max(500).refine((items) =>
  new Set(items.map((i) => i.personaId)).size === items.length, 'Las personas no deben repetirse')
export const checklistSchema = z.array(checklist).max(500)
const respuesta = z.object({
  id: uuid, codigo: z.string(), titulo: z.string(), descripcion: z.string().nullable(),
  tipoId: uuid.nullable(), estacaId: uuid.nullable(), inicio: fecha.nullable(), fin: fecha.nullable(),
  lugar: z.string().nullable(), estado, coordinadorUsuarioId: uuid.nullable(),
  beneficiariosObjetivo: z.number().int().nullable(), objetivos: z.array(z.string()).nullable(),
  presupuesto: z.object({ estimado: z.string(), gastado: z.string(), saldo: z.string() }),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})
export class ActividadIdDto extends createZodDto(z.object({ id: uuid })) {}
export class ListarActividadesDto extends createZodDto(listarActividadesSchema) {}
export class CrearActividadDto extends createZodDto(crearActividadSchema) {}
export class EditarActividadDto extends createZodDto(editarActividadSchema) {}
export class EstadoActividadDto extends createZodDto(z.strictObject({ estado })) {}
export class AsignacionesDto extends createZodDto(asignacionesSchema) {}
export class ChecklistDto extends createZodDto(checklistSchema) {}
export class ActividadRespuestaDto extends createZodDto(respuesta) {}
export class ActividadDetalleDto extends createZodDto(respuesta.extend({
  asignaciones: z.array(asignacion), checklist: z.array(checklist.extend({ id: uuid }))
})) {}
export class ListaActividadesDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
