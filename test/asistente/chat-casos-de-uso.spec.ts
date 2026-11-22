import type { AuthUser } from '../../src/modules/auth/domain/auth.domain'
import type { ConfigAsistente } from '../../src/modules/asistente/application/config'
import { ConsultarSeguimiento } from '../../src/modules/asistente/application/consultar-seguimiento.use-case'
import { ConversarAsistente } from '../../src/modules/asistente/application/conversar-asistente.use-case'
import { MensajeInvalido } from '../../src/modules/asistente/domain/chat'
import { ProveedorIAError, RespuestaIAInvalida } from '../../src/modules/asistente/domain/asistente'
import { estimarCostoUsd } from '../../src/modules/asistente/domain/costo'
import type { AcuerdoSeguimiento } from '../../src/modules/asistente/domain/seguimiento'
import { ANA, ESTACA_A, LlmFalso, LUIS, REUNION_A, RelojFijo, RepositorioEnMemoria, USUARIO } from './soporte'

const TODAS = { kind: 'all' } as const
const actor: AuthUser = { id: USUARIO, email: 'u@example.test', displayName: 'Usuario', role: 'coordinador', stakeId: ESTACA_A, mustChangePassword: false }

const acuerdo = (extra: Partial<AcuerdoSeguimiento> = {}): AcuerdoSeguimiento => ({ acuerdoId: crypto.randomUUID(), reunionId: REUNION_A,
  reunionTitulo: 'Consejo semanal', reunionFecha: new Date('2026-11-15T15:00:00Z'), texto: 'Enviar el informe de asistencia',
  responsableId: LUIS.id, responsableNombre: LUIS.nombre, plazo: '2026-11-20', estado: 'Pendiente', reportadoEn: null, notaReporte: null, ...extra })

function armar(config: Partial<ConfigAsistente> = {}) {
  const reloj = new RelojFijo() // sábado 21 de noviembre de 2026, 10:00 en Lima
  const repo = new RepositorioEnMemoria(reloj)
  const llm = new LlmFalso()
  const cfg: ConfigAsistente = { activo: true, modelo: 'claude-opus-5-5', maxCaracteres: 12000, cuotaDiaria: 20, topeMensualUsd: 5,
    modeloChat: 'claude-sonnet-5-5', cuotaChatDiaria: 3, ...config }
  const caso = new ConversarAsistente(repo, llm, new ConsultarSeguimiento(repo, reloj), reloj, cfg)
  return { reloj, repo, llm, caso }
}

describe('conversar con Jasito', () => {
  it('responde con IA usando solo la guía cuando la pregunta no necesita datos', async () => {
    const { caso, llm, repo } = armar()
    repo.acuerdos = [acuerdo()]
    const r = await caso.ejecutar('¿Qué hace el módulo de Finanzas?', [], actor, TODAS)

    expect(r).toMatchObject({ modo: 'ia', aviso: null, fuentes: ['guia'], estado: 'recordatorio',
      uso: { modelo: 'claude-sonnet-5-5', tokensEntrada: 800, tokensSalida: 100, costoEstimadoUsd: 0.0026 } })
    expect(r.acciones).toEqual([{ texto: 'Ir a Finanzas', ruta: '/finanzas' }])
    expect(llm.llamadasChat).toHaveLength(1)
    expect(llm.llamadasChat[0].datos).toBeNull()
    expect(llm.llamadasChat[0].guia).toContain('Matriz Presupuestal')
    expect(llm.llamadasChat[0]).toMatchObject({ rol: 'coordinador', hoy: '2026-11-21', mensaje: '¿Qué hace el módulo de Finanzas?' })
  })

  it('agrega los acuerdos del usuario cuando preguntan por pendientes, sin ids ni correos', async () => {
    const { caso, llm, repo } = armar()
    repo.acuerdos = [acuerdo({ responsableId: ANA.id, responsableNombre: ANA.nombre })]
    repo.personas.set(USUARIO, ANA.id)
    const r = await caso.ejecutar('¿Qué tengo pendiente?', [], actor, TODAS)

    expect(r.fuentes).toEqual(['guia', 'seguimiento'])
    expect(r.acciones.map((a) => a.ruta)).toContain('/seguimiento')
    const datos = llm.llamadasChat[0].datos ?? ''
    expect(datos).toContain('[TUYO]')
    expect(datos).toContain('Enviar el informe de asistencia')
    expect(JSON.stringify(llm.llamadasChat[0])).not.toContain(ANA.id)
    expect(JSON.stringify(llm.llamadasChat[0])).not.toContain('u@example.test')
  })

  it('una pregunta de continuación hereda el tema del turno anterior del usuario', async () => {
    const { caso, llm, repo } = armar()
    repo.acuerdos = [acuerdo()]
    await caso.ejecutar('¿y cuál es el primero?', [{ rol: 'usuario', texto: '¿Qué acuerdos vencen esta semana?' }, { rol: 'asistente', texto: 'Hay 1.' }], actor, TODAS)
    expect(llm.llamadasChat[0].datos).toContain('Enviar el informe de asistencia')
    expect(llm.llamadasChat[0].historial).toHaveLength(2)
  })

  it('respeta el alcance de Estaca al consultar los acuerdos', async () => {
    const { caso, llm, repo } = armar()
    repo.reuniones.push({ id: crypto.randomUUID(), titulo: 'Otra Estaca', iniciaEn: new Date('2026-11-15T15:00:00Z'), proximaEl: null,
      estacaId: '22222222-2222-4222-8222-222222222222' })
    repo.acuerdos = [acuerdo({ texto: 'Acuerdo de otra Estaca', reunionId: repo.reuniones[2].id })]
    await caso.ejecutar('¿Qué acuerdos hay pendientes?', [], actor, { kind: 'stake', stakeId: ESTACA_A })
    expect(llm.llamadasChat[0].datos).not.toContain('otra Estaca')
    expect(llm.llamadasChat[0].datos).toContain('No hay acuerdos abiertos')
  })

  it('rechaza mensajes vacíos o demasiado largos antes de gastar nada', async () => {
    const { caso, llm, repo } = armar()
    await expect(caso.ejecutar('   ', [], actor, TODAS)).rejects.toBeInstanceOf(MensajeInvalido)
    await expect(caso.ejecutar('x'.repeat(601), [], actor, TODAS)).rejects.toBeInstanceOf(MensajeInvalido)
    expect(llm.llamadasChat).toHaveLength(0)
    expect(repo.ejecuciones).toHaveLength(0)
  })

  it('registra solo cifras (tipo chat, sin reunión ni texto) y normaliza lo que dice el modelo', async () => {
    const { caso, llm, repo } = armar()
    llm.respuestaChat = { ...llm.respuestaChat, estado: 'volando', sugerencias: ['¿Uno?', '¿Uno?', ''] }
    const r = await caso.ejecutar('Hola, ¿qué puedes hacer?', [], actor, TODAS)
    expect(r.estado).toBe('consultando')
    expect(r.sugerencias).toEqual(['¿Uno?'])
    expect(repo.ejecuciones).toHaveLength(1)
    expect(repo.ejecuciones[0]).toMatchObject({ tipo: 'chat', reunionId: null, usuarioId: USUARIO, estado: 'ok', modelo: 'claude-sonnet-5-5' })
    expect(JSON.stringify(repo.ejecuciones)).not.toContain('qué puedes hacer')
  })
})

describe('modo básico: Jasito sigue siendo útil sin IA', () => {
  it('con el asistente apagado o sin clave responde con reglas fijas y no llama al modelo', async () => {
    const apagado = armar({ activo: false })
    apagado.repo.acuerdos = [acuerdo()]
    const r = await apagado.caso.ejecutar('¿Qué tengo pendiente?', [], actor, TODAS)
    expect(r).toMatchObject({ modo: 'basico', uso: null, aviso: expect.stringMatching(/no está disponible/), estado: 'recordatorio' })
    expect(r.respuesta).toContain('1 acuerdo(s) abiertos')

    const sinClave = armar()
    sinClave.llm.configurado = false
    expect((await sinClave.caso.ejecutar('Hola', [], actor, TODAS)).modo).toBe('basico')
    expect(apagado.llm.llamadasChat.length + sinClave.llm.llamadasChat.length).toBe(0)
  })

  it('al agotar la cuota diaria de chat responde en modo básico; otro usuario sigue con IA', async () => {
    const { caso, llm } = armar({ cuotaChatDiaria: 2 })
    await caso.ejecutar('Hola', [], actor, TODAS)
    await caso.ejecutar('Hola otra vez', [], actor, TODAS)
    const tercera = await caso.ejecutar('Una más', [], actor, TODAS)
    expect(tercera).toMatchObject({ modo: 'basico', aviso: expect.stringMatching(/límite de mensajes con IA de hoy/) })
    expect(llm.llamadasChat).toHaveLength(2)
    expect((await caso.ejecutar('Hola', [], { ...actor, id: crypto.randomUUID() }, TODAS)).modo).toBe('ia')
  })

  it('la cuota del chat es independiente de la de análisis de minutas y cuenta desde la medianoche de Lima', async () => {
    const { caso, repo } = armar({ cuotaChatDiaria: 1 })
    const base = { usuarioId: USUARIO, reunionId: null, modelo: 'm', estado: 'ok' as const, tokensEntrada: 0, tokensSalida: 0,
      tokensCacheLectura: 0, tokensCacheEscritura: 0, costoUsd: 0, duracionMs: 0, acuerdosPropuestos: 0 }
    repo.ejecuciones.push({ ...base, tipo: 'minuta', id: 'm1', creadaEn: new Date('2026-11-21T14:00:00Z') },
      { ...base, tipo: 'chat', id: 'ayer', creadaEn: new Date('2026-11-21T04:00:00Z') })
    expect((await caso.ejecutar('Hola', [], actor, TODAS)).modo).toBe('ia')
    expect((await caso.ejecutar('Hola', [], actor, TODAS)).modo).toBe('basico')
  })

  it('al alcanzar el tope mensual de gasto responde en modo básico', async () => {
    const { caso, repo, llm } = armar({ topeMensualUsd: 0.001 })
    repo.ejecuciones.push({ usuarioId: 'otro', tipo: 'minuta', reunionId: null, modelo: 'm', estado: 'ok', tokensEntrada: 0, tokensSalida: 0,
      tokensCacheLectura: 0, tokensCacheEscritura: 0, costoUsd: 0.01, duracionMs: 0, acuerdosPropuestos: 0, id: 'x', creadaEn: new Date('2026-11-05T15:00:00Z') })
    const r = await caso.ejecutar('Hola', [], actor, TODAS)
    expect(r).toMatchObject({ modo: 'basico', aviso: expect.stringMatching(/tope de gasto/) })
    expect(llm.llamadasChat).toHaveLength(0)
  })

  it('si el proveedor falla o responde algo ilegible degrada a modo básico y registra el error', async () => {
    for (const error of [new ProveedorIAError('caído'), new RespuestaIAInvalida()]) {
      const { caso, llm, repo } = armar()
      llm.errorChat = error
      const r = await caso.ejecutar('¿Qué hace Finanzas?', [], actor, TODAS)
      expect(r).toMatchObject({ modo: 'basico', aviso: expect.stringMatching(/no respondió/) })
      expect(r.respuesta).toContain('Finanzas')
      expect(repo.ejecuciones[0]).toMatchObject({ tipo: 'chat', estado: 'error', costoUsd: 0 })
    }
  })

  it('si el modelo ya gastó tokens antes de fallar (respuesta inválida o rechazo) se registran y cuentan para el tope', async () => {
    const uso = { modelo: 'claude-sonnet-5-5', tokensEntrada: 1200, tokensSalida: 2000, tokensCacheLectura: 0, tokensCacheEscritura: 0 }
    const costo = estimarCostoUsd(uso)
    expect(costo).toBeGreaterThan(0)
    for (const error of [new RespuestaIAInvalida(uso), new ProveedorIAError('rechazó', uso)]) {
      const { caso, llm, repo } = armar()
      llm.errorChat = error
      const r = await caso.ejecutar('¿Qué hace Finanzas?', [], actor, TODAS)
      expect(r.modo).toBe('basico')
      expect(repo.ejecuciones[0]).toMatchObject({ estado: 'error', modelo: 'claude-sonnet-5-5', tokensEntrada: 1200, tokensSalida: 2000, costoUsd: costo })
      // El gasto cuenta para el tope mensual aunque la respuesta no se haya podido usar.
      expect(await repo.gastoEstimadoUsd(new Date('2026-11-01T00:00:00Z'))).toBeCloseTo(costo, 6)
    }
  })

  it('un error de programación no se disfraza de modo básico', async () => {
    const { caso, llm } = armar()
    llm.errorChat = new TypeError('bug')
    await expect(caso.ejecutar('Hola', [], actor, TODAS)).rejects.toThrow('bug')
  })

  it('una respuesta vacía del modelo se reemplaza por la básica', async () => {
    const { caso, llm } = armar()
    llm.respuestaChat = { ...llm.respuestaChat, respuesta: '   ' }
    expect((await caso.ejecutar('Hola', [], actor, TODAS)).modo).toBe('basico')
  })
})
