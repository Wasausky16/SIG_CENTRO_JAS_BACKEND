import { AccessDeniedError } from '../../src/common/domain-error'
import { AnalizarMinuta } from '../../src/modules/asistente/application/analizar-minuta.use-case'
import type { ConfigAsistente } from '../../src/modules/asistente/application/config'
import { ConsultarEstado } from '../../src/modules/asistente/application/consultar-estado.use-case'
import { ConsultarSeguimiento } from '../../src/modules/asistente/application/consultar-seguimiento.use-case'
import { RegistrarRevision } from '../../src/modules/asistente/application/registrar-revision.use-case'
import { AsistenteNoDisponible, CuotaDiariaExcedida, EjecucionNoEncontrada, MinutaInvalida, ProveedorIAError,
  RespuestaIAInvalida, ReunionNoDisponible, TopeMensualAlcanzado } from '../../src/modules/asistente/domain/asistente'
import { ANA, AuditoriaEnMemoria, ESTACA_A, ESTACA_B, LlmFalso, LUIS, MINUTA, REUNION_A, REUNION_CENTRO,
  RelojFijo, RepositorioEnMemoria, USUARIO } from './soporte'

const TODAS = { kind: 'all' } as const
const SOLO_A = { kind: 'stake', stakeId: ESTACA_A } as const
const SOLO_B = { kind: 'stake', stakeId: ESTACA_B } as const

function armar(config: Partial<ConfigAsistente> = {}) {
  const reloj = new RelojFijo()
  const repo = new RepositorioEnMemoria(reloj)
  const llm = new LlmFalso()
  const audit = new AuditoriaEnMemoria()
  const cfg: ConfigAsistente = { activo: true, modelo: 'claude-opus-5-5', maxCaracteres: 12000, cuotaDiaria: 20,
    topeMensualUsd: 5, modeloChat: 'claude-sonnet-5-5', cuotaChatDiaria: 60, ...config }
  return { reloj, repo, llm, audit, cfg, analizar: new AnalizarMinuta(repo, llm, audit, reloj, cfg) }
}

describe('analizar la minuta de una reunión', () => {
  it('devuelve un borrador con responsables resueltos y registra el uso sin guardar el texto', async () => {
    const { analizar, repo, llm, audit } = armar()
    const r = await analizar.ejecutar(REUNION_A, `  ${MINUTA}  `, USUARIO, SOLO_A)

    expect(r.acuerdos).toEqual([
      expect.objectContaining({ texto: 'Enviar el informe de asistencia', responsableId: LUIS.id, plazo: '2026-11-27', requiereRevision: false }),
      expect.objectContaining({ texto: 'Reservar la capilla', responsableId: ANA.id, requiereRevision: false })
    ])
    expect(r.resumen).toBe('Se coordinó el informe y la reserva de la capilla.')
    expect(r.uso).toEqual({ modelo: 'claude-opus-5-5', tokensEntrada: 1500, tokensSalida: 600, costoEstimadoUsd: 0.018 })

    // El modelo recibe solo nombres y fechas, nunca ids; la próxima reunión por defecto es una semana después.
    expect(llm.llamadas[0]).toEqual({ tituloReunion: 'Consejo semanal', fechaReunion: '2026-11-15', proximaReunion: '2026-11-22',
      integrantes: [ANA.nombre, LUIS.nombre], minuta: MINUTA })
    expect(JSON.stringify(llm.llamadas[0])).not.toContain(ANA.id)

    expect(repo.ejecuciones).toHaveLength(1)
    expect(repo.ejecuciones[0]).toMatchObject({ id: r.ejecucionId, usuarioId: USUARIO, reunionId: REUNION_A, estado: 'ok',
      acuerdosPropuestos: 2, tokensEntrada: 1500, tokensSalida: 600, costoUsd: 0.018 })
    expect(JSON.stringify(repo.ejecuciones)).not.toContain('informe de asistencia')
    expect(audit.eventos).toEqual([{ actorUserId: USUARIO, action: 'asistente.minuta_analizada', entity: 'reunion', entityId: REUNION_A }])
  })

  it('usa la próxima reunión indicada cuando existe', async () => {
    const { analizar, llm } = armar()
    await analizar.ejecutar(REUNION_CENTRO, MINUTA, USUARIO, TODAS)
    expect(llm.llamadas[0].proximaReunion).toBe('2026-11-22')
  })

  it('no hace nada si el asistente está apagado o no hay clave', async () => {
    const apagado = armar({ activo: false })
    await expect(apagado.analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(AsistenteNoDisponible)
    const sinClave = armar()
    sinClave.llm.configurado = false
    await expect(sinClave.analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(AsistenteNoDisponible)
    for (const caso of [apagado, sinClave]) {
      expect(caso.llm.llamadas).toHaveLength(0)
      expect(caso.repo.ejecuciones).toHaveLength(0)
    }
  })

  it('rechaza notas vacías o demasiado largas antes de llamar al modelo', async () => {
    const { analizar, llm } = armar({ maxCaracteres: 500 })
    await expect(analizar.ejecutar(REUNION_A, '   corto   ', USUARIO, TODAS)).rejects.toBeInstanceOf(MinutaInvalida)
    await expect(analizar.ejecutar(REUNION_A, 'x'.repeat(501), USUARIO, TODAS)).rejects.toThrow(/máximo de 500/)
    expect(llm.llamadas).toHaveLength(0)
  })

  it('respeta el alcance por Estaca: otra Estaca no ve la reunión y el Centro solo lo editan roles de Centro', async () => {
    const { analizar, llm } = armar()
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, SOLO_B)).rejects.toBeInstanceOf(ReunionNoDisponible)
    await expect(analizar.ejecutar(REUNION_CENTRO, MINUTA, USUARIO, SOLO_A)).rejects.toBeInstanceOf(AccessDeniedError)
    await expect(analizar.ejecutar(crypto.randomUUID(), MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(ReunionNoDisponible)
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, { kind: 'none' })).rejects.toBeInstanceOf(ReunionNoDisponible)
    expect(llm.llamadas).toHaveLength(0)
  })

  it('aplica la cuota diaria contando desde la medianoche de Lima', async () => {
    const { analizar, repo, llm } = armar({ cuotaDiaria: 2 })
    const previa = { usuarioId: USUARIO, tipo: 'minuta' as const, reunionId: REUNION_A, modelo: 'm', estado: 'ok' as const, tokensEntrada: 0,
      tokensSalida: 0, tokensCacheLectura: 0, tokensCacheEscritura: 0, costoUsd: 0, duracionMs: 0, acuerdosPropuestos: 0 }
    // 23:00 del 20 en Lima (ayer) no cuenta; 01:00 del 21 en Lima (hoy) sí.
    repo.ejecuciones.push({ ...previa, id: 'ayer', creadaEn: new Date('2026-11-21T04:00:00Z') },
      { ...previa, id: 'hoy', creadaEn: new Date('2026-11-21T06:00:00Z') })
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(CuotaDiariaExcedida)
    expect(llm.llamadas).toHaveLength(1)
    // La cuota es por usuario: otra persona sigue pudiendo analizar.
    await expect(analizar.ejecutar(REUNION_A, MINUTA, crypto.randomUUID(), TODAS)).resolves.toBeDefined()
  })

  it('se detiene al alcanzar el tope mensual estimado y no cuenta el gasto de meses anteriores', async () => {
    const { analizar, repo } = armar({ topeMensualUsd: 0.05 })
    const previa = { usuarioId: 'otro', tipo: 'minuta' as const, reunionId: REUNION_A, modelo: 'm', estado: 'ok' as const, tokensEntrada: 0,
      tokensSalida: 0, tokensCacheLectura: 0, tokensCacheEscritura: 0, duracionMs: 0, acuerdosPropuestos: 0 }
    repo.ejecuciones.push({ ...previa, id: 'octubre', costoUsd: 99, creadaEn: new Date('2026-10-31T20:00:00Z') })
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS) // 0.018 de gasto este mes
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS) // 0.036
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS) // 0.054: ya pasó el tope
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(TopeMensualAlcanzado)
  })

  it('con tope 0 el asistente queda bloqueado', async () => {
    const { analizar } = armar({ topeMensualUsd: 0 })
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(TopeMensualAlcanzado)
  })

  it('registra el fallo del proveedor sin costo y lo informa sin éxito simulado', async () => {
    const { analizar, repo, llm, audit } = armar()
    llm.error = new ProveedorIAError('caído')
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(ProveedorIAError)
    expect(repo.ejecuciones[0]).toMatchObject({ estado: 'error', costoUsd: 0, tokensEntrada: 0, acuerdosPropuestos: 0 })
    expect(audit.eventos).toEqual([])

    llm.error = new Error('socket hang up con datos internos')
    const e = await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(ProveedorIAError)
    expect((e as Error).message).not.toContain('socket')

    llm.error = new RespuestaIAInvalida()
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(RespuestaIAInvalida)
  })

  it('si el modelo ya gastó tokens antes de fallar, el análisis los registra con su costo', async () => {
    const { analizar, repo, llm } = armar()
    const uso = { modelo: 'claude-sonnet-5-5', tokensEntrada: 1200, tokensSalida: 2000, tokensCacheLectura: 0, tokensCacheEscritura: 0 }
    llm.error = new RespuestaIAInvalida(uso)
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS).catch(() => undefined)
    expect(repo.ejecuciones[0]).toMatchObject({ estado: 'error', modelo: 'claude-sonnet-5-5', tokensEntrada: 1200, tokensSalida: 2000 })
    expect(repo.ejecuciones[0]?.costoUsd).toBeGreaterThan(0)
  })

  it('los intentos fallidos también cuentan para la cuota', async () => {
    const { analizar, llm } = armar({ cuotaDiaria: 1 })
    llm.error = new ProveedorIAError()
    await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS).catch(() => undefined)
    await expect(analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)).rejects.toBeInstanceOf(CuotaDiariaExcedida)
  })

  it('marca "sin_propuestas" cuando las notas no tienen acuerdos y avisa', async () => {
    const { analizar, repo, llm } = armar()
    llm.respuesta = { ...llm.respuesta, acuerdos: [] }
    const r = await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)
    expect(r.acuerdos).toEqual([])
    expect(r.advertencias).toEqual(['No se detectaron acuerdos en las notas'])
    expect(repo.ejecuciones[0].estado).toBe('sin_propuestas')
  })

  it('no inventa responsables: lo ambiguo o desconocido queda para revisión', async () => {
    const { analizar, repo, llm } = armar()
    repo.integrantesDatos = [ANA, { id: 'otra-ana', nombre: 'Ana Paredes' }, LUIS]
    llm.respuesta = { ...llm.respuesta, acuerdos: [
      { texto: 'Preparar la lección', responsable: 'Ana', plazo: null },
      { texto: 'Pedir el salón', responsable: 'Pedro', plazo: null }
    ] }
    const r = await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)
    expect(r.acuerdos.map((a) => a.responsableId)).toEqual([null, null])
    expect(r.acuerdos.map((a) => a.requiereRevision)).toEqual([true, true])
    expect(r.acuerdos[0].candidatos).toHaveLength(2)
  })
})

describe('registrar la revisión humana', () => {
  it('guarda qué hizo la persona y lo audita', async () => {
    const { analizar, repo, audit } = armar()
    const r = await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)
    await new RegistrarRevision(repo, audit).ejecutar(r.ejecucionId, { aceptados: 1, editados: 1, descartados: 0 }, USUARIO)
    expect(repo.ejecuciones[0].revision).toEqual({ aceptados: 1, editados: 1, descartados: 0 })
    expect(audit.eventos.at(-1)).toMatchObject({ action: 'asistente.revision_registrada', entityId: r.ejecucionId })
  })

  it('solo quien hizo el análisis puede registrar su revisión', async () => {
    const { analizar, repo, audit } = armar()
    const r = await analizar.ejecutar(REUNION_A, MINUTA, USUARIO, TODAS)
    const revisar = new RegistrarRevision(repo, audit)
    await expect(revisar.ejecutar(r.ejecucionId, { aceptados: 1, editados: 0, descartados: 0 }, crypto.randomUUID()))
      .rejects.toBeInstanceOf(EjecucionNoEncontrada)
    await expect(revisar.ejecutar(crypto.randomUUID(), { aceptados: 0, editados: 0, descartados: 0 }, USUARIO))
      .rejects.toBeInstanceOf(EjecucionNoEncontrada)
    expect(repo.ejecuciones[0].revision).toBeUndefined()
  })
})

describe('seguimiento semanal', () => {
  const acuerdo = (extra: object) => ({ acuerdoId: crypto.randomUUID(), reunionId: REUNION_A, reunionTitulo: 'Consejo semanal',
    reunionFecha: new Date('2026-11-15T15:00:00Z'), texto: 'Enviar el informe', responsableId: LUIS.id,
    responsableNombre: LUIS.nombre, plazo: '2026-11-20', estado: 'Pendiente' as const,
    reportadoEn: null, notaReporte: null, ...extra })

  it('marca como propios los recordatorios de la persona de la cuenta', async () => {
    const reloj = new RelojFijo()
    const repo = new RepositorioEnMemoria(reloj)
    repo.personas.set(USUARIO, LUIS.id)
    repo.acuerdos = [acuerdo({}), acuerdo({ responsableId: ANA.id, responsableNombre: ANA.nombre, plazo: null }),
      acuerdo({ estado: 'Cumplido' })]
    const r = await new ConsultarSeguimiento(repo, reloj).ejecutar(USUARIO, TODAS)
    expect(r.hoy).toBe('2026-11-21')
    expect(r.personaId).toBe(LUIS.id)
    expect(r.recordatorios.map((x) => [x.nivel, x.esMio])).toEqual([['vencido', true], ['pendiente', false]])
    expect(r.resumenes[0]).toMatchObject({ total: 3, cumplidos: 1, porcentajeAtendido: 33 })
  })

  it('una cuenta sin persona vinculada ve el seguimiento pero ninguno es suyo', async () => {
    const reloj = new RelojFijo()
    const repo = new RepositorioEnMemoria(reloj)
    repo.acuerdos = [acuerdo({})]
    const r = await new ConsultarSeguimiento(repo, reloj).ejecutar(USUARIO, TODAS)
    expect(r.personaId).toBeNull()
    expect(r.recordatorios[0].esMio).toBe(false)
  })

  it('respeta el alcance por Estaca', async () => {
    const reloj = new RelojFijo()
    const repo = new RepositorioEnMemoria(reloj)
    repo.acuerdos = [acuerdo({})]
    expect((await new ConsultarSeguimiento(repo, reloj).ejecutar(USUARIO, SOLO_B)).recordatorios).toEqual([])
    expect((await new ConsultarSeguimiento(repo, reloj).ejecutar(USUARIO, SOLO_A)).recordatorios).toHaveLength(1)
  })
})

describe('estado del asistente', () => {
  it('informa el motivo cuando no está disponible y la cuota restante cuando sí', async () => {
    const { repo, reloj, llm, cfg } = armar({ cuotaDiaria: 3 })
    const estado = new ConsultarEstado(repo, llm, reloj, cfg)
    expect(await estado.ejecutar(USUARIO)).toEqual({ disponible: true, motivo: null, modelo: 'claude-opus-5-5',
      maxCaracteres: 12000, cuotaDiaria: 3, usadosHoy: 0, modeloChat: 'claude-sonnet-5-5', cuotaChatDiaria: 60, usadosChatHoy: 0 })
    llm.configurado = false
    expect((await estado.ejecutar(USUARIO)).motivo).toMatch(/clave/)
    expect((await new ConsultarEstado(repo, llm, reloj, { ...cfg, activo: false }).ejecutar(USUARIO)))
      .toMatchObject({ disponible: false, motivo: expect.stringMatching(/apagado/) })
  })
})
