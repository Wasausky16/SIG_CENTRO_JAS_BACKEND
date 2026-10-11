import { type ArgumentsHost, Catch, type ExceptionFilter } from '@nestjs/common'
import { AccessDeniedError, DomainError } from './domain-error'

// Forma mínima de la respuesta de Fastify que usamos; evita depender de los tipos de `fastify`.
interface ReplyLike {
  status(code: number): { send(body: unknown): unknown }
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const reply = host.switchToHttp().getResponse<ReplyLike>()
    if (error instanceof AccessDeniedError) {
      void reply.status(403).send({ statusCode: 403, error: 'Forbidden', message: error.message })
      return
    }
    void reply.status(409).send({ statusCode: 409, error: 'Conflict', message: error.message })
  }
}
