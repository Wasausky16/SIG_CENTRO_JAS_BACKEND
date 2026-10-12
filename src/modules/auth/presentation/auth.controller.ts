import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Patch,
  Post,
  Req,
  Res,
  UnauthorizedException
} from '@nestjs/common'
import {
  ApiBadRequestResponse,
  ApiCookieAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse
} from '@nestjs/swagger'
import { ChangePassword } from '../application/change-password.use-case'
import { Login } from '../application/login.use-case'
import { Logout } from '../application/logout.use-case'
import { UpdateProfile } from '../application/update-profile.use-case'
import {
  type AuthUser,
  InvalidCredentialsError,
  PasswordReusedError,
  WrongCurrentPasswordError
} from '../domain/auth.domain'
import { AuthUserDto, ChangePasswordDto, LoginDto, LoginResponseDto, UpdateProfileDto } from './auth.dto'
import {
  AllowPendingPassword,
  CurrentSessionId,
  CurrentUser,
  type HttpReply,
  type HttpRequest,
  Public,
  SessionCookie
} from './http'

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly login: Login,
    private readonly logout: Logout,
    private readonly changePassword: ChangePassword,
    private readonly updateProfile: UpdateProfile,
    private readonly cookie: SessionCookie
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOkResponse({ type: LoginResponseDto, description: 'Sesión iniciada; la cookie HttpOnly viaja en Set-Cookie' })
  @ApiUnauthorizedResponse({ description: 'Credenciales inválidas (mismo mensaje para cualquier causa)' })
  @ApiTooManyRequestsResponse({ description: 'Límite de intentos de login por IP excedido' })
  async iniciarSesion(
    @Body() dto: LoginDto,
    @Req() request: HttpRequest,
    @Res({ passthrough: true }) reply: HttpReply
  ) {
    try {
      const result = await this.login.ejecutar({
        email: dto.email,
        password: dto.password,
        ip: request.ip ?? null,
        userAgent: typeof request.headers['user-agent'] === 'string' ? request.headers['user-agent'] : null
      })
      reply.setCookie(this.cookie.name, result.token, {
        httpOnly: true,
        secure: this.cookie.secure,
        sameSite: 'lax',
        path: '/',
        expires: result.expiresAt
      })
      return { user: result.user }
    } catch (error) {
      if (error instanceof InvalidCredentialsError) throw new UnauthorizedException(error.message)
      throw error
    }
  }

  @Post('logout')
  @AllowPendingPassword()
  @HttpCode(204)
  @ApiCookieAuth('session')
  @ApiNoContentResponse({ description: 'Sesión cerrada y cookie eliminada' })
  async cerrarSesion(@CurrentSessionId() sessionId: string, @CurrentUser() user: AuthUser, @Res({ passthrough: true }) reply: HttpReply) {
    await this.logout.ejecutar(sessionId, user.id)
    reply.clearCookie(this.cookie.name, { path: '/', secure: this.cookie.secure, httpOnly: true, sameSite: 'lax' })
  }

  @Get('me')
  @AllowPendingPassword()
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: AuthUserDto })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  yo(@CurrentUser() user: AuthUser) {
    return user
  }

  @Patch('me')
  @ApiCookieAuth('session')
  @ApiOkResponse({ type: AuthUserDto, description: 'Datos propios actualizados (solo el nombre visible)' })
  @ApiUnauthorizedResponse({ description: 'Sin sesión válida' })
  async editarPerfil(@Body() dto: UpdateProfileDto, @CurrentUser() user: AuthUser) {
    return this.updateProfile.ejecutar(user, dto.displayName)
  }

  @Post('change-password')
  @AllowPendingPassword()
  @HttpCode(204)
  @ApiCookieAuth('session')
  @ApiNoContentResponse({ description: 'Contraseña cambiada; las demás sesiones se cierran' })
  @ApiBadRequestResponse({ description: 'Contraseña actual incorrecta o nueva igual a la actual' })
  async cambiarPassword(
    @Body() dto: ChangePasswordDto,
    @CurrentUser() user: AuthUser,
    @CurrentSessionId() sessionId: string
  ) {
    try {
      await this.changePassword.ejecutar({
        userId: user.id,
        sessionId,
        currentPassword: dto.currentPassword,
        newPassword: dto.newPassword
      })
    } catch (error) {
      if (error instanceof WrongCurrentPasswordError || error instanceof PasswordReusedError) {
        throw new BadRequestException(error.message)
      }
      throw error
    }
  }
}
