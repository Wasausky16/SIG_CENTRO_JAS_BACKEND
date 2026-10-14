import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const estado = z.enum(['Pendiente', 'En Progreso', 'En Revisión', 'Completada'])
const prioridad = z.enum(['Baja', 'Media', 'Alta', 'Urgente'])
const datos = z.strictObject({
  titulo: z.string().trim().min(1).max(200),
  descripcion: z.string().trim().max(5000).nullable().optional(),
  responsableId: uuid.nullable().optional(), actividadId: uuid.nullable().optional(),
  estacaId: uuid.nullable().optional(), venceEl: z.iso.date().nullable().optional(),
  prioridad: prioridad.optional(), estado: estado.optional(),
  horasEstimadas: z.string().regex(/^(0|[1-9]\d{0,3})(\.\d{1,2})?$/).nullable().optional(),
  etiquetas: z.array(z.string().trim().min(1).max(80)).max(30).nullable().optional()
})
export class TareaIdDto extends createZodDto(z.object({ id: uuid })) {}
export class CrearTareaDto extends createZodDto(datos) {}
export class EditarTareaDto extends createZodDto(datos.partial().refine((v) => Object.keys(v).length > 0)) {}
export class ListarTareasDto extends createZodDto(z.object({
  estacaId: uuid.optional(), estado: estado.optional(), prioridad: prioridad.optional(),
  actividadId: uuid.optional(), responsableId: uuid.optional(),
  sincronizada: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  q: z.string().trim().min(1).max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
const respuesta = z.object({
  id: uuid, titulo: z.string(), descripcion: z.string().nullable(), responsableId: uuid.nullable(),
  actividadId: uuid.nullable(), estacaId: uuid.nullable(), venceEl: z.iso.date().nullable(),
  prioridad, estado, horasEstimadas: z.string().nullable(), etiquetas: z.array(z.string()).nullable(),
  syncStatus: z.enum(['no_sincronizada', 'sincronizada', 'fallida']), syncError: z.string().nullable(),
  trelloCardId: z.string().nullable(), trelloCardUrl: z.string().nullable(),
  trelloListId: z.string().nullable(), trelloSyncedAt: z.iso.datetime().nullable(),
  creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})
export class TareaRespuestaDto extends createZodDto(respuesta) {}
export class ListaTareasDto extends createZodDto(z.object({
  items: z.array(respuesta), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
