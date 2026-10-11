import { Module } from '@nestjs/common'
import { GestionarPersonas } from './application/gestionar-personas.use-case'
import { PersonaRepository } from './application/ports/persona.repository'
import { PersonaDrizzleRepository } from './infrastructure/persona.drizzle.repository'
import { PersonasController } from './presentation/personas.controller'

@Module({
  controllers: [PersonasController],
  providers: [GestionarPersonas, { provide: PersonaRepository, useClass: PersonaDrizzleRepository }]
})
export class PersonasModule {}
