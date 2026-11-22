import { AuditLog, type AuditEvent } from '../../src/modules/auditoria/application/ports/audit-log'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { AsistenteRepository, type NuevaEjecucion, type ReunionAsistente,
  type RevisionEjecucion, type TipoEjecucion } from '../../src/modules/asistente/application/ports/asistente.repository'
import { LlmClient, type EntradaChat, type EntradaExtraccion } from '../../src/modules/asistente/application/ports/llm.client'
import { Reloj } from '../../src/modules/asistente/application/ports/reloj'
import type { Integrante, SalidaExtraccion } from '../../src/modules/asistente/domain/asistente'
import type { SalidaChat } from '../../src/modules/asistente/domain/chat'
import type { AcuerdoSeguimiento } from '../../src/modules/asistente/domain/seguimiento'

// Datos sintéticos compartidos por las pruebas del asistente. Ningún nombre corresponde a una persona real.
export const ESTACA_A = '11111111-1111-4111-8111-111111111111'
export const ESTACA_B = '22222222-2222-4222-8222-222222222222'
export const ANA: Integrante = { id: '33333333-3333-4333-8333-333333333331', nombre: 'Ana Condori Vega' }
export const LUIS: Integrante = { id: '33333333-3333-4333-8333-333333333332', nombre: 'Luis Tapia Rojas' }
export const REUNION_A = '44444444-4444-4444-8444-444444444441'
export const REUNION_CENTRO = '44444444-4444-4444-8444-444444444442'
export const USUARIO = '55555555-5555-4555-8555-555555555551'

export const MINUTA = 'Se acordó que Luis envíe el informe de asistencia. Ana reservará la capilla para el viernes.'

export class RelojFijo extends Reloj {
  // 10:00 en Lima del sábado 21 de noviembre de 2026.
  constructor(public actual = new Date('2026-11-21T15:00:00Z')) { super() }
  ahora() { return this.actual }
}

export class AuditoriaEnMemoria extends AuditLog {
  readonly eventos: AuditEvent[] = []
  async record(event: AuditEvent) { this.eventos.push(event) }
  async recordOrFail(event: AuditEvent) { this.eventos.push(event) }
  async listar() { return { items: [], total: 0 } }
}

export class LlmFalso extends LlmClient {
  configurado = true
  llamadas: EntradaExtraccion[] = []
  respuesta: SalidaExtraccion = {
    resumen: 'Se coordinó el informe y la reserva de la capilla.',
    acuerdos: [
      { texto: 'Enviar el informe de asistencia', responsable: 'Luis', plazo: '2026-11-27' },
      { texto: 'Reservar la capilla', responsable: 'Ana', plazo: '2026-11-27' }
    ],
    uso: { modelo: 'claude-opus-5-5', tokensEntrada: 1500, tokensSalida: 600, tokensCacheLectura: 0, tokensCacheEscritura: 0 }
  }
  error: Error | null = null
  llamadasChat: EntradaChat[] = []
  respuestaChat: SalidaChat = {
    respuesta: 'Tienes 1 acuerdo vencido. Ábrelo en Seguimiento.', estado: 'recordatorio', sugerencias: ['¿Cuáles vencen hoy?'],
    uso: { modelo: 'claude-sonnet-5-5', tokensEntrada: 800, tokensSalida: 100, tokensCacheLectura: 0, tokensCacheEscritura: 0 }
  }
  errorChat: Error | null = null
  disponible() { return this.configurado }
  async conversar(entrada: EntradaChat) {
    this.llamadasChat.push(entrada)
    if (this.errorChat) throw this.errorChat
    return this.respuestaChat
  }
  async extraerAcuerdos(entrada: EntradaExtraccion) {
    this.llamadas.push(entrada)
    if (this.error) throw this.error
    return this.respuesta
  }
}

interface EjecucionGuardada extends NuevaEjecucion {
  id: string
  creadaEn: Date
  revision?: RevisionEjecucion
}

const visible = (estacaId: string | null, scope: StakeScope) => scope.kind === 'all' ||
  (scope.kind === 'stake' && (estacaId === null || estacaId === scope.stakeId))

export class RepositorioEnMemoria extends AsistenteRepository {
  reuniones: ReunionAsistente[] = [
    { id: REUNION_A, titulo: 'Consejo semanal', iniciaEn: new Date('2026-11-15T15:00:00Z'), proximaEl: null, estacaId: ESTACA_A },
    { id: REUNION_CENTRO, titulo: 'Consejo del Centro', iniciaEn: new Date('2026-11-15T15:00:00Z'), proximaEl: '2026-11-22', estacaId: null }
  ]
  integrantesDatos: Integrante[] = [ANA, LUIS]
  ejecuciones: EjecucionGuardada[] = []
  acuerdos: AcuerdoSeguimiento[] = []
  personas = new Map<string, string>()
  constructor(private readonly reloj: Reloj) { super() }

  async reunionVisible(id: string, scope: StakeScope) {
    return this.reuniones.find((r) => r.id === id && visible(r.estacaId, scope)) ?? null
  }
  async integrantes() { return this.integrantesDatos }
  async contarEjecuciones(usuarioId: string, desde: Date, tipo: TipoEjecucion) {
    return this.ejecuciones.filter((e) => e.usuarioId === usuarioId && e.tipo === tipo && e.creadaEn >= desde).length
  }
  async gastoEstimadoUsd(desde: Date) {
    return this.ejecuciones.filter((e) => e.creadaEn >= desde).reduce((total, e) => total + e.costoUsd, 0)
  }
  async registrarEjecucion(datos: NuevaEjecucion) {
    const id = crypto.randomUUID()
    this.ejecuciones.push({ ...datos, id, creadaEn: this.reloj.ahora() })
    return id
  }
  async registrarRevision(id: string, usuarioId: string, revision: RevisionEjecucion) {
    const e = this.ejecuciones.find((v) => v.id === id && v.usuarioId === usuarioId)
    if (!e) return false
    e.revision = revision
    return true
  }
  async acuerdosParaSeguimiento(scope: StakeScope) {
    // El alcance se aplica en el repositorio real; aquí se simula con la Estaca de la reunión.
    const estaca = new Map(this.reuniones.map((r) => [r.id, r.estacaId]))
    return this.acuerdos.filter((a) => visible(estaca.get(a.reunionId) ?? null, scope))
  }
  async personaDeUsuario(usuarioId: string) { return this.personas.get(usuarioId) ?? null }
}
