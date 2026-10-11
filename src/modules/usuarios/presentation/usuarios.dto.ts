import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { ROLES_USUARIO } from '../domain/usuario'

export const usuarioIdSchema = z.object({ id: z.uuid() })
export const listarUsuariosSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})
export const crearUsuarioSchema = z.strictObject({
  email: z.email().max(254),
  displayName: z.string().trim().min(2).max(120),
  role: z.enum(ROLES_USUARIO),
  // Obligatoria para roles de Estaca (coordinador, voluntario, lectura); nula para roles de Centro.
  stakeId: z.uuid().nullable().optional()
})
export const editarUsuarioSchema = crearUsuarioSchema.partial().refine(
  (valor) => Object.keys(valor).length > 0, 'Se requiere al menos un cambio'
)
export const usuarioSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  role: z.enum(ROLES_USUARIO),
  stakeId: z.uuid().nullable(),
  isActive: z.boolean(),
  mustChangePassword: z.boolean(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime()
})
export const listaUsuariosSchema = z.object({
  items: z.array(usuarioSchema), total: z.number().int(),
  page: z.number().int(), limit: z.number().int()
})
export const usuarioCreadoSchema = z.object({
  usuario: usuarioSchema,
  passwordTemporal: z.string()
})

export class UsuarioIdDto extends createZodDto(usuarioIdSchema) {}
export class ListarUsuariosDto extends createZodDto(listarUsuariosSchema) {}
export class CrearUsuarioDto extends createZodDto(crearUsuarioSchema) {}
export class EditarUsuarioDto extends createZodDto(editarUsuarioSchema) {}
export class UsuarioDto extends createZodDto(usuarioSchema) {}
export class ListaUsuariosDto extends createZodDto(listaUsuariosSchema) {}
export class UsuarioCreadoDto extends createZodDto(usuarioCreadoSchema) {}
