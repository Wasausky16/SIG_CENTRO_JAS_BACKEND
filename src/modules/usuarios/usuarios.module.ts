import { Module } from '@nestjs/common'
import { GestionarUsuarios } from './application/gestionar-usuarios.use-case'
import { CodificadorPassword, UsuariosRepository } from './application/ports/usuarios.repository'
import { PasswordBcrypt } from './infrastructure/password.bcrypt'
import { UsuariosDrizzleRepository } from './infrastructure/usuarios.drizzle.repository'
import { UsuariosController } from './presentation/usuarios.controller'

@Module({
  controllers: [UsuariosController],
  providers: [
    GestionarUsuarios,
    { provide: UsuariosRepository, useClass: UsuariosDrizzleRepository },
    { provide: CodificadorPassword, useClass: PasswordBcrypt }
  ]
})
export class UsuariosModule {}
