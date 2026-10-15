import 'reflect-metadata'
import { AuditLog } from '../src/modules/auditoria/application/ports/audit-log'
import type { StakeScope } from '../src/modules/auth/domain/auth.domain'
import { GestionarAppsScript } from '../src/modules/integraciones/application/gestionar-apps-script.use-case'
import { GestionarGoogle } from '../src/modules/integraciones/application/gestionar-google.use-case'
import { AppsScriptClient, type PayloadAppsScript } from '../src/modules/integraciones/application/ports/apps-script.client'
import { type GuardarConexion, ConexionRepository } from '../src/modules/integraciones/application/ports/conexion.repository'
import { DatosExternosRepository } from '../src/modules/integraciones/application/ports/datos-externos.repository'
import { GoogleCalendarClient } from '../src/modules/integraciones/application/ports/google-calendar.client'
import { construirIcs } from '../src/modules/integraciones/domain/ics'
import { type Conexion, type EventoCalendario, EstadoOAuthInvalido, esUrlAppsScript, IntegracionNoConfigurada,
  ProveedorExternoError, type Proveedor, type TokensGoogle, UrlAppsScriptInvalida } from '../src/modules/integraciones/domain/integracion'
import { HmacStateSigner } from '../src/modules/integraciones/infrastructure/hmac-state-signer'
import type { AuthUser } from '../src/modules/auth/domain/auth.domain'
import type { GestionarGoogle as GestionarGoogleTipo } from '../src/modules/integraciones/application/gestionar-google.use-case'
import { GoogleController } from '../src/modules/integraciones/presentation/google.controller'

const ACTOR = '99999999-9999-4999-8999-999999999999'
const OTRO = '88888888-8888-4888-8888-888888888888'
const TODOS: StakeScope = { kind: 'all' }
const URL_VALIDA = 'https://script.google.com/macros/s/AKfycbx-sintetico/exec'

class ConexionesEnMemoria extends ConexionRepository {
  filas = new Map<string, Conexion>()
  async buscar(p: Proveedor, e: string | null) { return this.filas.get(`${p}:${e ?? '*'}`) ?? null }
  async guardar(d: GuardarConexion) {
    const fila: Conexion = { id: crypto.randomUUID(), proveedor: d.proveedor, estacaId: d.estacaId,
      secreto: d.secreto, config: d.config, actualizadoEn: new Date() }
    this.filas.set(`${d.proveedor}:${d.estacaId ?? '*'}`, fila)
    return fila
  }
  async eliminar(p: Proveedor, e: string | null) { return this.filas.delete(`${p}:${e ?? '*'}`) }
}

const EVENTOS: EventoCalendario[] = [
  { clave: 'actividad:a1', tipo: 'actividad', titulo: 'Taller; de, liderazgo', lugar: 'Salón 1', descripcion: 'Línea 1\nLínea 2',
    desde: '2026-11-05', hasta: null, conHora: false },
  { clave: 'reunion:r1', tipo: 'reunion', titulo: 'Reunión semanal', lugar: null, descripcion: null,
    desde: '2026-11-06T00:00:00.000Z', hasta: '2026-11-06T02:00:00.000Z', conHora: true }
]

class DatosFalsos extends DatosExternosRepository {
  async eventos() { return EVENTOS }
  async voluntarios() {
    return [{ id: 'p1', nombre: 'Voluntario Demo', area: 'Logística', rol: 'Apoyo', estado: 'Activo',
      habilidades: ['cocina'], disponibilidad: 'Sábados' }]
  }
  async actividades() {
    return [{ codigo: 'ACT-1', titulo: 'Taller', tipo: 'Capacitación', inicio: '2026-11-05', fin: '2026-11-05',
      lugar: 'Salón 1', estado: 'Planificada', presupuesto: '100.00', gastado: '40.00', beneficiarios: 30 }]
  }
  async finanzas() {
    return [{ id: 'f1', tipo: 'Egreso', categoria: 'Insumos', monto: '40.00', fecha: '2026-10-30',
      descripcion: 'Compra', actividad: 'ACT-1', metodoPago: 'Efectivo', comprobante: '' }]
  }
}

const auditoria = { record: async () => undefined } as unknown as AuditLog

describe('construirIcs', () => {
  const ics = construirIcs(EVENTOS, new Date('2026-10-14T12:00:00.000Z'))

  it('usa CRLF, escapa texto y termina el calendario', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true)
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true)
    expect(ics).toContain('SUMMARY:Taller\\; de\\, liderazgo')
    expect(ics).toContain('DESCRIPTION:Línea 1\\nLínea 2')
  })

  it('el evento de todo el día termina el día siguiente (fin exclusivo)', () => {
    expect(ics).toContain('DTSTART;VALUE=DATE:20261105')
    expect(ics).toContain('DTEND;VALUE=DATE:20261106')
  })

  it('el evento con hora conserva el instante en UTC', () => {
    expect(ics).toContain('DTSTART:20261106T000000Z')
    expect(ics).toContain('DTEND:20261106T020000Z')
  })
})

describe('esUrlAppsScript', () => {
  it('solo acepta aplicaciones web de script.google.com por https', () => {
    expect(esUrlAppsScript(URL_VALIDA)).toBe(true)
    expect(esUrlAppsScript('http://script.google.com/macros/s/x/exec')).toBe(false)
    expect(esUrlAppsScript('https://script.google.com.evil.test/macros/s/x/exec')).toBe(false)
    expect(esUrlAppsScript('https://169.254.169.254/macros/')).toBe(false)
    expect(esUrlAppsScript('no es una url')).toBe(false)
  })
})

describe('GestionarAppsScript', () => {
  function armar() {
    const repo = new ConexionesEnMemoria()
    const enviados: PayloadAppsScript[] = []
    const cliente = new (class extends AppsScriptClient {
      async enviar(_url: string, p: PayloadAppsScript) { enviados.push(p) }
    })()
    return { repo, enviados, gestionar: new GestionarAppsScript(repo, new DatosFalsos(), cliente, auditoria) }
  }

  it('genera la clave una sola vez y la incrusta en el código', async () => {
    const { gestionar } = armar()
    const a = (await gestionar.codigo(ACTOR)).codigo
    const b = (await gestionar.codigo(ACTOR)).codigo
    expect(a).toBe(b)
    expect(a).toMatch(/const CLAVE_SINCRONIZACION = '[0-9a-f]{48}'/)
  })

  it('rechaza URLs que no son de Apps Script y conserva la clave al guardar la URL', async () => {
    const { gestionar, repo } = armar()
    await gestionar.codigo(ACTOR)
    await expect(gestionar.guardarUrl('https://example.com/exec', ACTOR)).rejects.toBeInstanceOf(UrlAppsScriptInvalida)
    expect(await gestionar.guardarUrl(URL_VALIDA, ACTOR)).toEqual({ webAppUrl: URL_VALIDA, configurada: true })
    expect((await repo.buscar('apps_script', null))!.secreto).toContain('clave')
  })

  it('no sincroniza sin clave y URL', async () => {
    const { gestionar, enviados } = armar()
    await expect(gestionar.sincronizar(TODOS, ACTOR)).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    await gestionar.codigo(ACTOR)
    await expect(gestionar.sincronizar(TODOS, ACTOR)).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    expect(enviados).toHaveLength(0)
  })

  it('envía solo datos minimizados, con la clave y sin documento, teléfono ni correo', async () => {
    const { gestionar, enviados } = armar()
    await gestionar.codigo(ACTOR)
    await gestionar.guardarUrl(URL_VALIDA, ACTOR)
    const resultado = await gestionar.sincronizar(TODOS, ACTOR)
    expect(resultado).toEqual({ voluntarios: 1, actividades: 1, finanzas: 1 })
    expect(enviados[0].clave).toMatch(/^[0-9a-f]{48}$/)
    expect(enviados[0].datos.voluntarios[0]).toEqual(['p1', 'Voluntario Demo', 'Logística', 'Apoyo', 'Activo', ['cocina'], 'Sábados'])
    expect(JSON.stringify(enviados[0])).not.toMatch(/dni|phone|telefono|email|correo|document/i)
  })
})

describe('HmacStateSigner', () => {
  const firma = new HmacStateSigner({ SESSION_SECRET: 's'.repeat(40) })

  it('acepta su propio state solo para el mismo usuario', () => {
    const state = firma.firmar(ACTOR)
    expect(firma.verificar(state, ACTOR)).toBe(true)
    expect(firma.verificar(state, OTRO)).toBe(false)
  })

  it('rechaza state manipulado, de otra clave o expirado', () => {
    const state = firma.firmar(ACTOR)
    const [cuerpo] = state.split('.')
    expect(firma.verificar(`${cuerpo}.firma-falsa`, ACTOR)).toBe(false)
    expect(firma.verificar('basura', ACTOR)).toBe(false)
    expect(new HmacStateSigner({ SESSION_SECRET: 'x'.repeat(40) }).verificar(state, ACTOR)).toBe(false)
    const ahora = Date.now()
    jest.spyOn(Date, 'now').mockReturnValue(ahora + 11 * 60 * 1000)
    expect(firma.verificar(state, ACTOR)).toBe(false)
    jest.restoreAllMocks()
  })
})

describe('GestionarGoogle', () => {
  class GoogleFalso extends GoogleCalendarClient {
    guardados: string[] = []
    renovaciones = 0
    fallar = false
    existentes = new Set<string>()
    urlAutorizacion(state: string) { return `https://accounts.example/auth?state=${state}` }
    async canjearCodigo(): Promise<TokensGoogle> {
      return { refreshToken: 'refresh-sintetico', accessToken: 'access-1', expiraEn: Date.now() + 3_600_000 }
    }
    async renovar() { this.renovaciones++; return { accessToken: 'access-2', expiraEn: Date.now() + 3_600_000 } }
    async calendarioPrincipal() { return { id: 'centro@example.test', correo: 'centro@example.test' } }
    async guardarEvento(_t: string, _c: string, e: EventoCalendario) {
      if (this.fallar) throw new ProveedorExternoError('Google Calendar')
      this.guardados.push(e.clave)
      return this.existentes.has(e.clave)
    }
  }

  function armar(configurada = true) {
    const repo = new ConexionesEnMemoria()
    const cliente = new GoogleFalso()
    const firma = new HmacStateSigner({ SESSION_SECRET: 's'.repeat(40) })
    const entorno = configurada ? { clientId: 'id', clientSecret: 'secreto' } : {}
    return { repo, cliente, firma, gestionar: new GestionarGoogle(repo, new DatosFalsos(), cliente, firma, auditoria, entorno) }
  }

  async function conectada() {
    const ctx = armar()
    const state = ctx.firma.firmar(ACTOR)
    await ctx.gestionar.completar('codigo', state, ACTOR)
    return ctx
  }

  it('sin credenciales de la app no inicia la autorización', () => {
    expect(() => armar(false).gestionar.autorizar(ACTOR)).toThrow(IntegracionNoConfigurada)
  })

  it('rechaza un state generado para otro usuario', async () => {
    const { gestionar, firma } = armar()
    await expect(gestionar.completar('codigo', firma.firmar(OTRO), ACTOR)).rejects.toBeInstanceOf(EstadoOAuthInvalido)
    expect((await gestionar.estado()).conectada).toBe(false)
  })

  it('conecta, guarda cifrable el secreto y no lo expone en el estado', async () => {
    const { gestionar } = await conectada()
    const estado = await gestionar.estado()
    expect(estado).toEqual({ configurada: true, conectada: true, correo: 'centro@example.test',
      calendarioId: 'centro@example.test' })
    expect(JSON.stringify(estado)).not.toContain('refresh-sintetico')
  })

  it('cuenta creados y actualizados de forma idempotente', async () => {
    const { gestionar, cliente } = await conectada()
    cliente.existentes.add('actividad:a1')
    expect(await gestionar.sincronizar(TODOS, ACTOR)).toEqual({ creados: 1, actualizados: 1, fallidos: 0, total: 2 })
    expect(cliente.guardados).toEqual(['actividad:a1', 'reunion:r1'])
  })

  it('si Google rechaza todo, falla en vez de informar éxito', async () => {
    const { gestionar, cliente } = await conectada()
    cliente.fallar = true
    await expect(gestionar.sincronizar(TODOS, ACTOR)).rejects.toBeInstanceOf(ProveedorExternoError)
  })

  it('renueva el access token vencido y lo guarda', async () => {
    const { gestionar, cliente, repo } = await conectada()
    const fila = (await repo.buscar('google', null))!
    fila.secreto = JSON.stringify({ refreshToken: 'refresh-sintetico', accessToken: 'viejo', expiraEn: Date.now() - 1000 })
    await gestionar.sincronizar(TODOS, ACTOR)
    expect(cliente.renovaciones).toBe(1)
    expect(JSON.parse((await repo.buscar('google', null))!.secreto!).accessToken).toBe('access-2')
  })

  it('sin conexión no sincroniza y desconectar la elimina', async () => {
    const { gestionar } = armar()
    await expect(gestionar.sincronizar(TODOS, ACTOR)).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    const ctx = await conectada()
    await ctx.gestionar.desconectar(ACTOR)
    expect((await ctx.gestionar.estado()).conectada).toBe(false)
  })
})
describe('GoogleController.callback', () => {
  const FRONT = 'http://localhost:4010'
  const actor = { id: ACTOR } as AuthUser

  function armar(completar: () => Promise<void>) {
    const gestionar = { completar } as unknown as GestionarGoogleTipo
    const reply = { redirect: jest.fn() }
    return { reply, controlador: new GoogleController(gestionar, FRONT) }
  }

  it('redirige con 302 explícito al volver conectado (sin 302 el navegador se queda en blanco)', async () => {
    const { reply, controlador } = armar(async () => undefined)
    await controlador.callback({ code: 'c', state: 's' }, actor, reply)
    expect(reply.redirect).toHaveBeenCalledWith(`${FRONT}/integraciones?conectado=ok`, 302)
  })

  it('redirige con el motivo cuando el state es inválido, Google deniega o el proveedor falla', async () => {
    const invalido = armar(async () => { throw new EstadoOAuthInvalido() })
    await invalido.controlador.callback({ code: 'c', state: 's' }, actor, invalido.reply)
    expect(invalido.reply.redirect).toHaveBeenCalledWith(`${FRONT}/integraciones?google_error=estado`, 302)

    const denegado = armar(async () => undefined)
    await denegado.controlador.callback({ error: 'access_denied' }, actor, denegado.reply)
    expect(denegado.reply.redirect).toHaveBeenCalledWith(`${FRONT}/integraciones?google_error=denegado`, 302)

    const proveedor = armar(async () => { throw new ProveedorExternoError('Google Calendar') })
    await proveedor.controlador.callback({ code: 'c', state: 's' }, actor, proveedor.reply)
    expect(proveedor.reply.redirect).toHaveBeenCalledWith(`${FRONT}/integraciones?google_error=proveedor`, 302)
  })
})
