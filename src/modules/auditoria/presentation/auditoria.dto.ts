import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

export const listarAuditoriaSchema = z.object({
  actorId: z.uuid().optional(),
  accion: z.string().min(1).max(100).optional(),
  entidad: z.string().min(1).max(100).optional(),
  desde: z.iso.datetime({ offset: true }).optional(),
  hasta: z.iso.datetime({ offset: true }).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
}).refine((filtro) => !filtro.desde || !filtro.hasta || Date.parse(filtro.desde) <= Date.parse(filtro.hasta),
  'El inicio debe ser anterior al fin')

export const entradaAuditoriaSchema = z.object({
  id: z.uuid(),
  actorUserId: z.uuid().nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().nullable(),
  metadata: z.object({ campos: z.array(z.string()).optional() }),
  ip: z.string().nullable(),
  createdAt: z.iso.datetime()
})

export const listaAuditoriaSchema = z.object({
  items: z.array(entradaAuditoriaSchema),
  total: z.number().int(),
  page: z.number().int(),
  limit: z.number().int()
})

export class ListarAuditoriaDto extends createZodDto(listarAuditoriaSchema) {}
export class ListaAuditoriaDto extends createZodDto(listaAuditoriaSchema) {}
