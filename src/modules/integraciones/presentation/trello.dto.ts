import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const texto = z.string().trim().max(200)
const alcance = z.object({ estacaId: z.uuid().optional() })

export class TrelloAlcanceDto extends createZodDto(alcance) {}
export class TrelloListasQueryDto extends createZodDto(alcance.extend({ boardId: z.string().trim().min(1).max(64) })) {}
export class TrelloProbarDto extends createZodDto(z.strictObject({
  apiKey: z.string().trim().min(1).max(200).optional(),
  token: z.string().trim().min(1).max(300).optional(),
  estacaId: z.uuid().optional()
})) {}
export class TrelloGuardarDto extends createZodDto(z.strictObject({
  apiKey: z.string().trim().min(1).max(200).optional(),
  token: z.string().trim().min(1).max(300).optional(),
  boardId: texto.optional(), boardName: texto.optional(), listTodoId: texto.optional(),
  listDoingId: texto.optional(), listDoneId: texto.optional(),
  estacaId: z.uuid().optional()
}).refine((v) => Boolean(v.apiKey) === Boolean(v.token), { message: 'apiKey y token se envían juntos' })) {}

export class TrelloEstadoDto extends createZodDto(z.object({
  boardId: z.string(), boardName: z.string(), listTodoId: z.string(), listDoingId: z.string(),
  listDoneId: z.string(), conectado: z.boolean(), entornoDisponible: z.boolean()
})) {}
export class TrelloTablerosDto extends createZodDto(z.object({
  tableros: z.array(z.object({ id: z.string(), name: z.string(), url: z.string() }))
})) {}
export class TrelloListasDto extends createZodDto(z.object({
  listas: z.array(z.object({ id: z.string(), name: z.string() }))
})) {}
