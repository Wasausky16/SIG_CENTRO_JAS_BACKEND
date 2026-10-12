import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, USER_ROLES } from '../domain/auth.domain'

export const loginSchema = z.object({
  email: z.email().max(254),
  // En login no se aplica la política de longitud: solo se compara con el hash guardado.
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH)
})

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(PASSWORD_MAX_LENGTH),
  newPassword: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH)
})

export const authUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string(),
  role: z.enum(USER_ROLES),
  stakeId: z.uuid().nullable(),
  mustChangePassword: z.boolean()
})

export const loginResponseSchema = z.object({ user: authUserSchema })

// Solo el nombre visible: rol, correo y estado los administra un administrador.
export const updateProfileSchema = z.strictObject({ displayName: z.string().trim().min(3).max(80) })

export class LoginDto extends createZodDto(loginSchema) {}
export class UpdateProfileDto extends createZodDto(updateProfileSchema) {}
export class ChangePasswordDto extends createZodDto(changePasswordSchema) {}
export class AuthUserDto extends createZodDto(authUserSchema) {}
export class LoginResponseDto extends createZodDto(loginResponseSchema) {}
