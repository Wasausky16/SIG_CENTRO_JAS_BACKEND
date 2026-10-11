import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

// El contrato HTTP vive aquí (zod) y de él salen la validación y el OpenAPI.
export const crearEstacaSchema = z.object({
  codigo: z.string().trim().min(2).max(12).regex(/^[A-Za-z0-9_-]+$/, 'Solo letras, números, guion y guion bajo'),
  nombre: z.string().trim().min(2).max(80)
})
export const editarEstacaSchema = crearEstacaSchema.partial().refine(
  (valor) => Object.keys(valor).length > 0, 'Se requiere al menos un cambio'
)
export const estacaIdSchema = z.object({ id: z.uuid() })
export const listarEstacasSchema = z.object({
  incluirInactivas: z.enum(['true', 'false']).transform((v) => v === 'true').default(false)
})

export const estacaSchema = z.object({
  id: z.uuid(),
  codigo: z.string(),
  nombre: z.string(),
  activa: z.boolean(),
  creadaEn: z.iso.datetime()
})

export class CrearEstacaDto extends createZodDto(crearEstacaSchema) {}
export class EditarEstacaDto extends createZodDto(editarEstacaSchema) {}
export class EstacaIdDto extends createZodDto(estacaIdSchema) {}
export class ListarEstacasDto extends createZodDto(listarEstacasSchema) {}
export class EstacaDto extends createZodDto(estacaSchema) {}
