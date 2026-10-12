import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

export const fotoIdSchema = z.object({ id: z.uuid() })
export class FotoIdDto extends createZodDto(fotoIdSchema) {}
export class FotoRespuestaDto extends createZodDto(z.object({ disponible: z.boolean() })) {}
