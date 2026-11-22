import { Reloj } from '../application/ports/reloj'

export class RelojSistema extends Reloj {
  ahora() { return new Date() }
}
