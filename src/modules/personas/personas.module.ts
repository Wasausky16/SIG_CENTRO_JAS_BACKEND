import { Module } from '@nestjs/common'
import { GestionarPersonas } from './application/gestionar-personas.use-case'
import { PersonaRepository } from './application/ports/persona.repository'
import { PersonaDrizzleRepository } from './infrastructure/persona.drizzle.repository'
import { PersonasController } from './presentation/personas.controller'
import { ComiteController } from './presentation/comite.controller'
import { GestionarComite } from './application/gestionar-comite.use-case'
import { ComiteRepository } from './application/ports/comite.repository'
import { ComiteDrizzleRepository } from './infrastructure/comite.drizzle.repository'

@Module({
  controllers: [PersonasController, ComiteController],
  providers: [GestionarPersonas, GestionarComite,
    { provide: PersonaRepository, useClass: PersonaDrizzleRepository },
    { provide: ComiteRepository, useClass: ComiteDrizzleRepository }]
})
export class PersonasModule {}
