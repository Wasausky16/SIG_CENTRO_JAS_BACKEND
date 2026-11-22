import { Inject, Injectable } from '@nestjs/common'
import { DESFASE_LIMA } from '../domain/asistente'
import { fechaEnLima } from '../domain/fechas'
import { ASISTENTE_CONFIG, type ConfigAsistente } from './config'
import { AsistenteRepository } from './ports/asistente.repository'
import { LlmClient } from './ports/llm.client'
import { Reloj } from './ports/reloj'

@Injectable()
export class ConsultarEstado {
  constructor(
    private readonly repo: AsistenteRepository,
    private readonly llm: LlmClient,
    private readonly reloj: Reloj,
    @Inject(ASISTENTE_CONFIG) private readonly config: ConfigAsistente
  ) {}

  /** Le dice a la interfaz si debe ofrecer el asistente y cuánto le queda al usuario hoy. */
  async ejecutar(usuarioId: string) {
    let motivo: string | null = null
    if (!this.config.activo) motivo = 'El asistente está apagado por el administrador'
    else if (!this.llm.disponible()) motivo = 'Falta configurar la clave del servicio de IA'
    const hoy = fechaEnLima(this.reloj.ahora())
    const usadosHoy = await this.repo.contarEjecuciones(usuarioId, new Date(`${hoy}T00:00:00${DESFASE_LIMA}`))
    return { disponible: motivo === null, motivo, modelo: this.config.modelo, maxCaracteres: this.config.maxCaracteres,
      cuotaDiaria: this.config.cuotaDiaria, usadosHoy }
  }
}
