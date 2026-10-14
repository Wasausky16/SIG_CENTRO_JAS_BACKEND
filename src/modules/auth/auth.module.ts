import { Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { ENV } from '../../config/config.module'
import type { Env } from '../../config/env'
import { Authenticate } from './application/authenticate.use-case'
import { ChangePassword } from './application/change-password.use-case'
import { UpdateProfile } from './application/update-profile.use-case'
import { Login } from './application/login.use-case'
import { Logout } from './application/logout.use-case'
import { PurgeSessions } from './application/purge-sessions.use-case'
import {
  AuthSettings,
  Clock,
  PasswordHasher,
  SessionRepository,
  SessionTokens,
  UserRepository
} from './application/ports/auth.ports'
import { SessionDrizzleRepository } from './infrastructure/session.drizzle.repository'
import { SessionPurgeScheduler } from './infrastructure/session-purge.scheduler'
import { BcryptPasswordHasher, HmacSessionTokens, SystemClock } from './infrastructure/security.adapters'
import { UserDrizzleRepository } from './infrastructure/user.drizzle.repository'
import { AuthController } from './presentation/auth.controller'
import { AuthGuard, OriginGuard, RolesGuard } from './presentation/guards'
import { SessionCookie } from './presentation/http'

// Orden de los guardias globales: origen (CSRF) → sesión → rol. Todo endpoint queda protegido por defecto.
@Module({
  controllers: [AuthController],
  providers: [
    Login,
    Logout,
    Authenticate,
    ChangePassword,
    UpdateProfile,
    PurgeSessions,
    SessionPurgeScheduler,
    { provide: UserRepository, useClass: UserDrizzleRepository },
    { provide: SessionRepository, useClass: SessionDrizzleRepository },
    { provide: PasswordHasher, useFactory: () => new BcryptPasswordHasher(12) },
    { provide: SessionTokens, inject: [ENV], useFactory: (env: Env) => new HmacSessionTokens(env.SESSION_SECRET) },
    { provide: Clock, useClass: SystemClock },
    {
      provide: AuthSettings,
      inject: [ENV],
      useFactory: (env: Env): AuthSettings => ({ sessionTtlMs: env.SESSION_TTL_HOURS * 60 * 60 * 1000 })
    },
    {
      provide: SessionCookie,
      inject: [ENV],
      useFactory: (env: Env): SessionCookie => {
        const secure = env.NODE_ENV === 'production'
        return { name: secure ? '__Host-sid' : 'sid', secure }
      }
    },
    { provide: APP_GUARD, useClass: OriginGuard },
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard }
  ],
  exports: [UserRepository, PasswordHasher]
})
export class AuthModule {}
