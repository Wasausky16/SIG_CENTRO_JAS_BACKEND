import { MensajeInvalido, MAX_MENSAJE_CHAT, MAX_TEXTO_TURNO, MAX_TURNOS_HISTORIAL, normalizarHistorial, normalizarSalida,
  validarMensaje, type TurnoChat } from '../../src/modules/asistente/domain/chat'
import { construirContexto, contarPorNivel, pideSeguimiento, responderSinIA, type DatosSeguimiento } from '../../src/modules/asistente/domain/contexto-chat'
import { GUIA, accionesDe, seleccionarSecciones } from '../../src/modules/asistente/domain/guia-sistema'
import type { Recordatorio } from '../../src/modules/asistente/domain/seguimiento'
import { ANA, LUIS } from './soporte'

const u = (texto: string): TurnoChat => ({ rol: 'usuario', texto })
const a = (texto: string): TurnoChat => ({ rol: 'asistente', texto })

const recordatorio = (extra: Partial<Recordatorio & { esMio: boolean }> = {}): Recordatorio & { esMio: boolean } => ({
  acuerdoId: '66666666-6666-4666-8666-666666666661', reunionId: '44444444-4444-4444-8444-444444444441', reunionTitulo: 'Consejo semanal',
  texto: 'Enviar el informe de asistencia', responsableId: LUIS.id, responsableNombre: LUIS.nombre, plazo: '2026-11-20', estado: 'Pendiente',
  nivel: 'vencido', diasRestantes: -2, mensaje: 'x', esMio: false, ...extra
})
const datos = (recordatorios: DatosSeguimiento['recordatorios']): DatosSeguimiento => ({ hoy: '2026-11-22', recordatorios, porVerificar: [], resumenes: [] })

describe('validar el mensaje del chat', () => {
  it('recorta, rechaza lo vacío y lo demasiado largo', () => {
    expect(validarMensaje('  ¿Qué tengo pendiente?  ')).toBe('¿Qué tengo pendiente?')
    expect(() => validarMensaje('   ')).toThrow(MensajeInvalido)
    expect(() => validarMensaje('x'.repeat(MAX_MENSAJE_CHAT + 1))).toThrow(/máximo de 600/)
    expect(validarMensaje('x'.repeat(MAX_MENSAJE_CHAT))).toHaveLength(MAX_MENSAJE_CHAT)
  })
})

describe('normalizar el historial que viene del navegador', () => {
  it('conserva los últimos turnos, quita vacíos y recorta cada texto', () => {
    const largo = Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? u(`p${i}`) : a(`r${i}`)))
    const r = normalizarHistorial(largo)
    expect(r.length).toBeLessThanOrEqual(MAX_TURNOS_HISTORIAL)
    expect(r.at(-1)?.texto).toBe('r19')
    expect(normalizarHistorial([u('   '), u('hola')])).toEqual([u('hola')])
    expect(normalizarHistorial([u('x'.repeat(MAX_TEXTO_TURNO + 50))])[0].texto).toHaveLength(MAX_TEXTO_TURNO)
  })

  it('siempre empieza por el usuario y alterna roles', () => {
    expect(normalizarHistorial([a('hola, soy Jasito'), u('hola')])).toEqual([u('hola')])
    expect(normalizarHistorial([u('uno'), u('dos'), a('r1'), a('r2')])).toEqual([u('uno\ndos'), a('r1\nr2')])
    expect(normalizarHistorial([])).toEqual([])
  })

  it('no modifica el arreglo recibido', () => {
    const original = [u('uno'), u('dos')]
    normalizarHistorial(original)
    expect(original).toEqual([u('uno'), u('dos')])
  })
})

describe('normalizar lo que responde el modelo', () => {
  it('acepta un gesto conocido y cambia uno desconocido por "consultando"', () => {
    expect(normalizarSalida({ respuesta: 'Hola', estado: 'recordatorio', sugerencias: [] }).estado).toBe('recordatorio')
    expect(normalizarSalida({ respuesta: 'Hola', estado: 'volando', sugerencias: [] }).estado).toBe('consultando')
  })

  it('limpia sugerencias: sin vacías, sin repetidas, cortas y como máximo tres', () => {
    const r = normalizarSalida({ respuesta: '  ok  ', estado: 'neutral',
      sugerencias: ['¿Uno?', '¿Uno?', '  ', 'x'.repeat(200), '¿Dos?', '¿Tres?', '¿Cuatro?'] })
    expect(r.respuesta).toBe('ok')
    expect(r.sugerencias).toEqual(['¿Uno?', '¿Dos?', '¿Tres?'])
  })
})

describe('guía del sistema', () => {
  it('encuentra la sección por palabras de la pregunta, sin importar tildes ni mayúsculas', () => {
    expect(seleccionarSecciones('¿Cómo ANALIZO las notas de la reunión?').map((s) => s.id)).toEqual(expect.arrayContaining(['analizar', 'reuniones']))
    expect(seleccionarSecciones('¿Cuáles son mis recordatorios pendientes?')[0].id).toBe('seguimiento')
    expect(seleccionarSecciones('¿Quién puede autorizar un desembolso de presupuesto?')[0].id).toBe('finanzas')
    expect(seleccionarSecciones('¿Quién puede verificar un acuerdo que ya reportaron?')[0].id).toBe('seguimiento')
    expect(seleccionarSecciones('¿Qué pasa si presidencia rechaza mi reporte?').map((s) => s.id)).toContain('seguimiento')
    expect(pideSeguimiento('¿Qué acuerdos están por verificar?')).toBe(true)
    expect(seleccionarSecciones('¿Qué es Jasito?')[0].id).toBe('jasito')
  })

  it('no inventa: sin coincidencias devuelve vacío y respeta el máximo', () => {
    expect(seleccionarSecciones('blablabla xyz')).toEqual([])
    expect(seleccionarSecciones('reunión tarea finanzas usuarios reportes', 2)).toHaveLength(2)
  })

  it('"rol" no se activa dentro de otras palabras', () => {
    expect(seleccionarSecciones('el control de la situación')).toEqual([])
    expect(seleccionarSecciones('¿qué rol tengo?').map((s) => s.id)).toContain('usuarios')
  })

  it('las acciones salen solo de la guía y sin repetir rutas', () => {
    const acciones = accionesDe([...GUIA.filter((s) => s.id === 'reuniones' || s.id === 'analizar'), ...GUIA.filter((s) => s.id === 'jasito')])
    expect(acciones).toEqual([{ texto: 'Ir a Reuniones y acuerdos', ruta: '/reuniones' }])
    for (const s of GUIA) {
      expect(s.id).toMatch(/^[a-z]+$/)
      expect(s.ruta === null || /^\/[a-z]+$/.test(s.ruta)).toBe(true)
      expect(s.texto.length).toBeGreaterThan(40)
    }
  })

  it('los identificadores de la guía son únicos', () => {
    expect(new Set(GUIA.map((s) => s.id)).size).toBe(GUIA.length)
  })
})

describe('cuándo se consultan los datos del usuario', () => {
  it('solo si la pregunta habla de acuerdos, plazos o recordatorios', () => {
    for (const texto of ['¿Qué tengo pendiente?', 'Mis acuerdos', '¿Qué vence hoy?', 'avance de la semana', '¿Hay algo atrasado?']) {
      expect(pideSeguimiento(texto)).toBe(true)
    }
    for (const texto of ['¿Cómo creo un usuario?', 'Explícame Finanzas', 'Gracias']) expect(pideSeguimiento(texto)).toBe(false)
  })
})

describe('contexto de seguimiento para el modelo', () => {
  it('lista primero los acuerdos del usuario y nunca incluye identificadores', () => {
    const texto = construirContexto(datos([
      recordatorio({ texto: 'Acuerdo de otra persona', esMio: false }),
      recordatorio({ texto: 'Acuerdo mío', esMio: true, nivel: 'vence_hoy', diasRestantes: 0, plazo: '2026-11-22' })
    ]))
    expect(texto.indexOf('Acuerdo mío')).toBeLessThan(texto.indexOf('Acuerdo de otra persona'))
    expect(texto).toContain('[TUYO]')
    expect(texto).toContain('vence hoy')
    expect(texto).toContain('vencido hace 2 días')
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/)
  })

  it('acota la cantidad de acuerdos y el largo de cada texto', () => {
    const muchos = Array.from({ length: 30 }, (_, i) => recordatorio({ texto: `Acuerdo ${i} ${'x'.repeat(400)}`, acuerdoId: String(i) }))
    const texto = construirContexto(datos(muchos))
    expect(texto.match(/^- /gm)).toHaveLength(12)
    expect(texto).toContain('(y 18 más)')
    expect(texto.length).toBeLessThan(4000)
  })

  it('dice cuando no hay acuerdos abiertos', () => {
    expect(construirContexto(datos([]))).toContain('No hay acuerdos abiertos')
  })

  it('cuenta por nivel', () => {
    expect(contarPorNivel([recordatorio(), recordatorio({ nivel: 'vence_hoy' }), recordatorio({ nivel: 'pendiente' })]))
      .toEqual({ total: 3, vencidos: 1, vencenHoy: 1, vencenPronto: 0 })
  })
})

describe('respuesta básica (sin IA)', () => {
  it('resume el seguimiento y marca "recordatorio" si hay urgentes', () => {
    const r = responderSinIA([], datos([recordatorio({ esMio: true }), recordatorio({ nivel: 'pendiente', texto: 'Otro' })]))
    expect(r.estado).toBe('recordatorio')
    expect(r.respuesta).toContain('2 acuerdo(s) abiertos')
    expect(r.respuesta).toContain('Enviar el informe de asistencia')
    expect(r.respuesta).not.toContain('Otro')
  })

  it('celebra cuando todo está al día y avisa si nada es del usuario', () => {
    expect(responderSinIA([], datos([])).estado).toBe('logro')
    const r = responderSinIA([], datos([recordatorio({ nivel: 'pendiente', esMio: false })]))
    expect(r.estado).toBe('analizando')
    expect(r.respuesta).toContain('Ninguno de los acuerdos abiertos figura a tu nombre')
  })

  it('sin datos usa la guía y, si tampoco hay, se presenta con sugerencias', () => {
    const guia = responderSinIA(seleccionarSecciones('¿Cómo funciona Finanzas?'), null)
    expect(guia.estado).toBe('sugiriendo')
    expect(guia.respuesta).toContain('Finanzas')
    const inicial = responderSinIA([], null)
    expect(inicial.estado).toBe('consultando')
    expect(inicial.sugerencias.length).toBeGreaterThan(0)
    expect(ANA.nombre).toBeDefined()
  })
})
