import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const id = z.uuid()
const nombre = z.string().trim().min(2).max(80)
export const listarBarriosSchema = z.object({
  estacaId: id.optional(),
  incluirInactivos: z.enum(['true', 'false']).transform((v) => v === 'true').default(false)
})
export const crearBarrioSchema = z.strictObject({ estacaId: id, nombre })
export const editarBarrioSchema = crearBarrioSchema.partial().refine(
  (v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio'
)
export const barrioIdSchema = z.object({ id })
export const barrioSchema = z.object({
  id, estacaId: id, nombre: z.string(), activo: z.boolean(), creadoEn: z.iso.datetime()
})
export class ListarBarriosDto extends createZodDto(listarBarriosSchema) {}
export class CrearBarrioDto extends createZodDto(crearBarrioSchema) {}
export class EditarBarrioDto extends createZodDto(editarBarrioSchema) {}
export class BarrioIdDto extends createZodDto(barrioIdSchema) {}
export class BarrioDto extends createZodDto(barrioSchema) {}
