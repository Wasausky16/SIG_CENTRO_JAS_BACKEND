import { Inject, Injectable } from '@nestjs/common'
import { AccessDeniedError, DomainError } from '../../../common/domain-error'
import { canWriteStake, type StakeScope } from '../../auth/domain/auth.domain'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { AsistenteNoDisponible, CuotaDiariaExcedida, DESFASE_LIMA, MinutaInvalida, ProveedorIAError, usoDelError,
  ReunionNoDisponible, TopeMensualAlcanzado, type SalidaExtraccion } from '../domain/asistente'
import { construirBorrador } from '../domain/construir-borrador'
import { estimarCostoUsd } from '../domain/costo'
import { fechaEnLima, sumarDias } from '../domain/fechas'
import { ASISTENTE_CONFIG, MIN_CARACTERES_MINUTA, type ConfigAsistente } from './config'
import { AsistenteRepository } from './ports/asistente.repository'
import { LlmClient } from './ports/llm.client'
import { Reloj } from './ports/reloj'

@Injectable()
export class AnalizarMinuta {
  constructor(
    private readonly repo: AsistenteRepository,
    private readonly llm: LlmClient,
    private readonly audit: AuditLog,
    private readonly reloj: Reloj,
    @Inject(ASISTENTE_CONFIG) private readonly config: ConfigAsistente
  ) {}

  /** Analiza las notas de una reunión y devuelve un BORRADOR de acuerdos: no crea nada, la persona decide. */
  async ejecutar(reunionId: string, texto: string, usuarioId: string, scope: StakeScope) {
    if (!this.config.activo || !this.llm.disponible()) throw new AsistenteNoDisponible()
    const minuta = texto.trim()
    if (minuta.length < MIN_CARACTERES_MINUTA) {
      throw new MinutaInvalida(`Escribe o pega las notas de la reunión (mínimo ${MIN_CARACTERES_MINUTA} caracteres)`)
    }
    if (minuta.length > this.config.maxCaracteres) {
      throw new MinutaInvalida(`Las notas superan el máximo de ${this.config.maxCaracteres} caracteres`)
    }
    const reunion = await this.repo.reunionVisible(reunionId, scope)
    if (!reunion) throw new ReunionNoDisponible()
    // Quien no puede editar la reunión tampoco puede analizarla.
    if (!canWriteStake(scope, reunion.estacaId)) throw new AccessDeniedError()

    const inicio = this.reloj.ahora()
    await this.verificarLimites(usuarioId, inicio)
    const integrantes = await this.repo.integrantes(reunion.estacaId)
    const fechaReunion = fechaEnLima(reunion.iniciaEn)

    let salida: SalidaExtraccion
    try {
      salida = await this.llm.extraerAcuerdos({
        tituloReunion: reunion.titulo, fechaReunion,
        proximaReunion: reunion.proximaEl ?? sumarDias(fechaReunion, 7),
        integrantes: integrantes.map((i) => i.nombre), minuta
      })
    } catch (error) {
      // Si el proveedor ya cobró tokens antes de fallar (respuesta inválida o rechazo), se registran: cuentan para el tope.
      const gastado = usoDelError(error)
      await this.repo.registrarEjecucion({ usuarioId, tipo: 'minuta', reunionId, modelo: gastado?.modelo ?? this.config.modelo, estado: 'error',
        tokensEntrada: gastado?.tokensEntrada ?? 0, tokensSalida: gastado?.tokensSalida ?? 0, tokensCacheLectura: gastado?.tokensCacheLectura ?? 0,
        tokensCacheEscritura: gastado?.tokensCacheEscritura ?? 0, costoUsd: gastado ? estimarCostoUsd(gastado) : 0,
        duracionMs: this.reloj.ahora().getTime() - inicio.getTime(), acuerdosPropuestos: 0 })
      throw error instanceof DomainError ? error : new ProveedorIAError()
    }

    const borrador = construirBorrador(salida, integrantes, fechaReunion)
    const costo = estimarCostoUsd(salida.uso)
    const ejecucionId = await this.repo.registrarEjecucion({ usuarioId, tipo: 'minuta', reunionId, modelo: salida.uso.modelo,
      estado: borrador.acuerdos.length > 0 ? 'ok' : 'sin_propuestas', tokensEntrada: salida.uso.tokensEntrada,
      tokensSalida: salida.uso.tokensSalida, tokensCacheLectura: salida.uso.tokensCacheLectura,
      tokensCacheEscritura: salida.uso.tokensCacheEscritura, costoUsd: costo,
      duracionMs: this.reloj.ahora().getTime() - inicio.getTime(), acuerdosPropuestos: borrador.acuerdos.length })
    // La auditoría registra quién y cuándo, nunca el contenido de las notas.
    await this.audit.record({ actorUserId: usuarioId, action: 'asistente.minuta_analizada', entity: 'reunion', entityId: reunionId })

    return { ejecucionId, ...borrador, uso: { modelo: salida.uso.modelo, tokensEntrada: salida.uso.tokensEntrada,
      tokensSalida: salida.uso.tokensSalida, costoEstimadoUsd: costo } }
  }

  private async verificarLimites(usuarioId: string, ahora: Date) {
    const hoy = fechaEnLima(ahora)
    const inicioDia = new Date(`${hoy}T00:00:00${DESFASE_LIMA}`)
    const inicioMes = new Date(`${hoy.slice(0, 7)}-01T00:00:00${DESFASE_LIMA}`)
    if (await this.repo.contarEjecuciones(usuarioId, inicioDia, 'minuta') >= this.config.cuotaDiaria) {
      throw new CuotaDiariaExcedida(this.config.cuotaDiaria)
    }
    if (await this.repo.gastoEstimadoUsd(inicioMes) >= this.config.topeMensualUsd) throw new TopeMensualAlcanzado()
  }
}
