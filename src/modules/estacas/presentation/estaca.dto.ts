import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

// El contrato HTTP vive aquí (zod) y de él salen la validación y el OpenAPI.
export const crearEstacaSchema = z.object({
  nombre: z.string().trim().min(2).max(80)
})

export const estacaSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  creadaEn: z.iso.datetime()
})

export class CrearEstacaDto extends createZodDto(crearEstacaSchema) {}
export class EstacaDto extends createZodDto(estacaSchema) {}
