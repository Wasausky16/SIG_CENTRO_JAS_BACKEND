import { Inject, Injectable } from '@nestjs/common'
import { DomainError } from '../../../common/domain-error'
import type { AuthUser, StakeScope } from '../../auth/domain/auth.domain'
import { DESFASE_LIMA, usoDelError, type UsoModelo } from '../domain/asistente'
import { normalizarHistorial, normalizarSalida, validarMensaje, type AccionChat, type EstadoJasito, type TurnoChat } from '../domain/chat'
import { construirContexto, pideSeguimiento, responderSinIA, type DatosSeguimiento } from '../domain/contexto-chat'
import { estimarCostoUsd } from '../domain/costo'
import { fechaEnLima } from '../domain/fechas'
import { RESUMEN_SISTEMA, accionesDe, seleccionarSecciones } from '../domain/guia-sistema'
import { ASISTENTE_CONFIG, type ConfigAsistente } from './config'
import { ConsultarSeguimiento } from './consultar-seguimiento.use-case'
import { AsistenteRepository } from './ports/asistente.repository'
import { LlmClient } from './ports/llm.client'
import { Reloj } from './ports/reloj'

export interface RespuestaChat {
  respuesta: string
  estado: EstadoJasito
  sugerencias: string[]
  acciones: AccionChat[]
  modo: 'ia' | 'basico'
  aviso: string | null
  fuentes: Array<'guia' | 'seguimiento'>
  uso: { modelo: string, tokensEntrada: number, tokensSalida: number, costoEstimadoUsd: number } | null
}

const AVISOS = {
  apagado: 'Estoy en modo básico: el asistente con IA no está disponible ahora.',
  cuota: 'Llegaste al límite de mensajes con IA de hoy. Te respondo en modo básico; mañana vuelvo con todo.',
  tope: 'El asistente alcanzó su tope de gasto del mes. Te respondo en modo básico.',
  fallo: 'El servicio de IA no respondió. Te respondí en modo básico.'
} as const

@Injectable()
export class ConversarAsistente {
  constructor(
    private readonly repo: AsistenteRepository,
    private readonly llm: LlmClient,
    private readonly seguimiento: ConsultarSeguimiento,
    private readonly reloj: Reloj,
    @Inject(ASISTENTE_CONFIG) private readonly config: ConfigAsistente
  ) {}

  /**
   * Responde una pregunta de la persona. Jasito nunca modifica datos: orienta y resume. Los datos del usuario (acuerdos)
   * solo se consultan, con su alcance de Estaca, cuando la pregunta los necesita. Si la IA no está disponible, se agotó la
   * cuota o falla, responde en modo básico con reglas fijas en lugar de devolver un error.
   */
  async ejecutar(texto: string, historial: readonly TurnoChat[], actor: AuthUser, scope: StakeScope): Promise<RespuestaChat> {
    const mensaje = validarMensaje(texto)
    const turnos = normalizarHistorial(historial)
    const inicio = this.reloj.ahora()
    // Una pregunta de seguimiento ("¿y cuáles vencieron?") hereda el tema del turno anterior del usuario.
    const previo = [...turnos].reverse().find((t) => t.rol === 'usuario')?.texto ?? ''
    const secciones = seleccionarSecciones(mensaje)
    const datos: DatosSeguimiento | null = pideSeguimiento(`${mensaje} ${previo}`) || secciones.some((s) => s.id === 'seguimiento')
      ? await this.seguimiento.ejecutar(actor.id, scope) : null
    const fuentes: RespuestaChat['fuentes'] = datos ? ['guia', 'seguimiento'] : ['guia']
    const acciones = accionesDe(datos ? [...secciones, ...seleccionarSecciones('seguimiento')] : secciones)

    const basica = (aviso: string | null): RespuestaChat => ({ ...responderSinIA(secciones, datos), acciones, modo: 'basico', aviso, fuentes, uso: null })

    const impedimento = await this.impedimento(actor.id, inicio)
    if (impedimento) return basica(AVISOS[impedimento])

    try {
      const salida = await this.llm.conversar({ rol: actor.role, hoy: fechaEnLima(inicio), historial: turnos, mensaje,
        guia: [RESUMEN_SISTEMA, ...secciones.map((s) => `${s.titulo}: ${s.texto}`)].join('\n\n'),
        datos: datos ? construirContexto(datos) : null })
      const costo = estimarCostoUsd(salida.uso)
      await this.registrar(actor.id, salida.uso, costo, 'ok', inicio)
      const limpia = normalizarSalida(salida)
      // Una respuesta vacía no sirve: se cambia por la básica en vez de mostrar una burbuja en blanco.
      if (limpia.respuesta.length === 0) return basica(AVISOS.fallo)
      return { ...limpia, acciones, modo: 'ia', aviso: null, fuentes,
        uso: { modelo: salida.uso.modelo, tokensEntrada: salida.uso.tokensEntrada, tokensSalida: salida.uso.tokensSalida, costoEstimadoUsd: costo } }
    } catch (error) {
      // Solo se degrada ante fallos del proveedor; un error de programación no se disfraza.
      if (!(error instanceof DomainError)) throw error
      // Si el proveedor ya cobró tokens antes de fallar (respuesta inválida o rechazo), se registran: cuentan para el tope.
      const gastado = usoDelError(error)
      await this.registrar(actor.id, gastado, gastado ? estimarCostoUsd(gastado) : 0, 'error', inicio)
      return basica(AVISOS.fallo)
    }
  }

  private async impedimento(usuarioId: string, ahora: Date): Promise<keyof typeof AVISOS | null> {
    if (!this.config.activo || !this.llm.disponible()) return 'apagado'
    const hoy = fechaEnLima(ahora)
    const inicioDia = new Date(`${hoy}T00:00:00${DESFASE_LIMA}`)
    const inicioMes = new Date(`${hoy.slice(0, 7)}-01T00:00:00${DESFASE_LIMA}`)
    if (await this.repo.contarEjecuciones(usuarioId, inicioDia, 'chat') >= this.config.cuotaChatDiaria) return 'cuota'
    if (await this.repo.gastoEstimadoUsd(inicioMes) >= this.config.topeMensualUsd) return 'tope'
    return null
  }

  private async registrar(usuarioId: string, uso: UsoModelo | null, costo: number, estado: 'ok' | 'error', inicio: Date) {
    await this.repo.registrarEjecucion({ usuarioId, tipo: 'chat', reunionId: null, modelo: uso?.modelo ?? this.config.modeloChat, estado,
      tokensEntrada: uso?.tokensEntrada ?? 0, tokensSalida: uso?.tokensSalida ?? 0, tokensCacheLectura: uso?.tokensCacheLectura ?? 0,
      tokensCacheEscritura: uso?.tokensCacheEscritura ?? 0, costoUsd: costo,
      duracionMs: this.reloj.ahora().getTime() - inicio.getTime(), acuerdosPropuestos: 0 })
  }
}
