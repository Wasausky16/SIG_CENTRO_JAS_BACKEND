import { Injectable } from '@nestjs/common'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { construirSeguimiento } from '../domain/seguimiento'
import { VENTANA_SEGUIMIENTO_DIAS } from './config'
import { AsistenteRepository } from './ports/asistente.repository'
import { Reloj } from './ports/reloj'

const MS_DIA = 86_400_000

@Injectable()
export class ConsultarSeguimiento {
  constructor(private readonly repo: AsistenteRepository, private readonly reloj: Reloj) {}

  /** Recordatorios de la semana y cumplimiento por reunión, calculados al consultar (sin tareas programadas). */
  async ejecutar(usuarioId: string, scope: StakeScope) {
    const ahora = this.reloj.ahora()
    const desde = new Date(ahora.getTime() - VENTANA_SEGUIMIENTO_DIAS * MS_DIA)
    const [acuerdos, personaId] = await Promise.all([
      this.repo.acuerdosParaSeguimiento(scope, desde), this.repo.personaDeUsuario(usuarioId)
    ])
    const { hoy, recordatorios, porVerificar, resumenes } = construirSeguimiento(acuerdos, ahora)
    return { hoy, personaId,
      recordatorios: recordatorios.map((r) => ({ ...r, esMio: personaId !== null && r.responsableId === personaId })),
      porVerificar: porVerificar.map((p) => ({ ...p, esMio: personaId !== null && p.responsableId === personaId })),
      resumenes }
  }
}
