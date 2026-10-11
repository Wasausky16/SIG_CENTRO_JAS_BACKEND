import { Injectable } from '@nestjs/common'
import { hash } from 'bcryptjs'
import { CodificadorPassword } from '../application/ports/usuarios.repository'

@Injectable()
export class PasswordBcrypt extends CodificadorPassword {
  hash(password: string) { return hash(password, 12) }
}
