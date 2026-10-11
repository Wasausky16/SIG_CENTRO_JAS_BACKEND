import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { TIPOS_CATALOGO } from '../domain/catalogo'

const tipo = z.enum(TIPOS_CATALOGO)
const etiqueta = z.string().trim().min(2).max(100)
export const listarCatalogosSchema = z.object({
  tipo: tipo.optional(),
  incluirInactivos: z.enum(['true', 'false']).transform((v) => v === 'true').default(false)
})
export const crearCatalogoSchema = z.strictObject({
  tipo, etiqueta, orden: z.number().int().min(0).optional()
})
export const editarCatalogoSchema = crearCatalogoSchema.extend({ activo: z.boolean().optional() })
  .partial().refine((v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')
export const catalogoIdSchema = z.object({ id: z.uuid() })
export const catalogoSchema = z.object({
  id: z.uuid(), tipo, etiqueta: z.string(), orden: z.number().int(), activo: z.boolean()
})
export class ListarCatalogosDto extends createZodDto(listarCatalogosSchema) {}
export class CrearCatalogoDto extends createZodDto(crearCatalogoSchema) {}
export class EditarCatalogoDto extends createZodDto(editarCatalogoSchema) {}
export class CatalogoIdDto extends createZodDto(catalogoIdSchema) {}
export class CatalogoDto extends createZodDto(catalogoSchema) {}
