import 'reflect-metadata'
import { AuditLog } from '../src/modules/auditoria/application/ports/audit-log'
import { GestionarTrello } from '../src/modules/integraciones/application/gestionar-trello.use-case'
import { type GuardarConexion, ConexionRepository } from '../src/modules/integraciones/application/ports/conexion.repository'
import { type DatosTarjeta, TrelloClient } from '../src/modules/integraciones/application/ports/trello.client'
import { SincronizarTarjeta } from '../src/modules/integraciones/application/sincronizar-tarjeta.use-case'
import { type TrelloEntorno, TrelloConexion } from '../src/modules/integraciones/application/trello-conexion'
import { type Conexion, IntegracionNoConfigurada, type CredencialesTrello,
  type Proveedor } from '../src/modules/integraciones/domain/integracion'
import { AesSecretProtector } from '../src/modules/proteccion-datos/infrastructure/aes-secret-protector'

const ESTACA = '11111111-1111-4111-8111-111111111111'
const ACTOR = '99999999-9999-4999-8999-999999999999'
const CLAVE = 'k'.repeat(40)
const CREDENCIALES: CredencialesTrello = { apiKey: 'clave-sintetica', token: 'token-sintetico' }

class ConexionesEnMemoria extends ConexionRepository {
  filas = new Map<string, Conexion>()
  private llave = (p: Proveedor, e: string | null) => `${p}:${e ?? '*'}`
  async buscar(p: Proveedor, e: string | null) { return this.filas.get(this.llave(p, e)) ?? null }
  async guardar(d: GuardarConexion) {
    const fila: Conexion = { id: crypto.randomUUID(), proveedor: d.proveedor, estacaId: d.estacaId,
      secreto: d.secreto, config: d.config, actualizadoEn: new Date() }
    this.filas.set(this.llave(d.proveedor, d.estacaId), fila)
    return fila
  }
  async eliminar(p: Proveedor, e: string | null) { return this.filas.delete(this.llave(p, e)) }
}

class TrelloFalso extends TrelloClient {
  llamadas: { credenciales: CredencialesTrello; tarjetaId: string | null; datos: DatosTarjeta }[] = []
  async tableros() { return [{ id: 'b1', name: 'Tablero', url: 'https://trello.test/b1' }] }
  async listas() { return [{ id: 'l1', name: 'Por hacer' }] }
  async guardarTarjeta(credenciales: CredencialesTrello, tarjetaId: string | null, datos: DatosTarjeta) {
    this.llamadas.push({ credenciales, tarjetaId, datos })
    return { id: tarjetaId ?? 'card-1', url: 'https://trello.test/c/1', listaId: datos.listaId }
  }
}

const auditoria = { record: async () => undefined } as unknown as AuditLog

function armar(entorno: TrelloEntorno = {}) {
  const repo = new ConexionesEnMemoria()
  const cliente = new TrelloFalso()
  const conexion = new TrelloConexion(repo, entorno)
  return { repo, cliente, gestionar: new GestionarTrello(repo, conexion, cliente, auditoria),
    sincronizar: new SincronizarTarjeta(conexion, cliente) }
}

const TAREA = { tarjetaId: null, titulo: 'Comprar insumos', descripcion: null, venceEl: '2026-11-01',
  estado: 'Pendiente' as const, estacaId: null }

describe('AesSecretProtector', () => {
  const protector = new AesSecretProtector({ APP_ENCRYPTION_KEY: CLAVE })

  it('cifra con nonce aleatorio y recupera el texto original', () => {
    const a = protector.seal('secreto')
    expect(a).not.toContain('secreto')
    expect(a).not.toBe(protector.seal('secreto'))
    expect(protector.open(a)).toBe('secreto')
  })

  it('rechaza un valor manipulado o de otra clave', () => {
    const sellado = protector.seal('secreto')
    const manipulado = sellado.slice(0, -1) + (sellado.endsWith('0') ? '1' : '0')
    expect(() => protector.open(manipulado)).toThrow('No se pudo descifrar')
    expect(() => new AesSecretProtector({ APP_ENCRYPTION_KEY: 'z'.repeat(40) }).open(sellado)).toThrow('No se pudo descifrar')
  })
})

describe('GestionarTrello', () => {
  it('guarda las credenciales y nunca las incluye en el estado', async () => {
    const { gestionar, repo } = armar()
    const estado = await gestionar.guardar(null, { ...CREDENCIALES, boardId: 'b1', listTodoId: 'l1' }, ACTOR)
    expect(estado).toEqual({ boardId: 'b1', boardName: '', listTodoId: 'l1', listDoingId: '', listDoneId: '',
      conectado: true, entornoDisponible: false })
    expect(JSON.stringify(estado)).not.toContain(CREDENCIALES.token)
    expect(JSON.parse((await repo.buscar('trello', null))!.secreto!)).toEqual(CREDENCIALES)
  })

  it('conserva las credenciales al editar solo tablero y listas', async () => {
    const { gestionar, repo } = armar()
    await gestionar.guardar(null, CREDENCIALES, ACTOR)
    await gestionar.guardar(null, { listDoneId: 'l3' }, ACTOR)
    const fila = (await repo.buscar('trello', null))!
    expect(JSON.parse(fila.secreto!)).toEqual(CREDENCIALES)
    expect(fila.config).toMatchObject({ listDoneId: 'l3' })
  })

  it('usa las variables del servidor solo si no hay nada enviado ni guardado', async () => {
    const { gestionar, repo } = armar({ apiKey: 'env-key', token: 'env-token' })
    expect((await gestionar.estado(null)).entornoDisponible).toBe(true)
    await gestionar.guardar(null, { boardId: 'b1' }, ACTOR)
    expect(JSON.parse((await repo.buscar('trello', null))!.secreto!)).toEqual({ apiKey: 'env-key', token: 'env-token' })
  })

  it('falla cerrado si no hay credenciales de ninguna fuente', async () => {
    const { gestionar } = armar()
    await expect(gestionar.probar(null, {})).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    await expect(gestionar.listas(null, 'b1')).rejects.toBeInstanceOf(IntegracionNoConfigurada)
  })

  it('desconectar elimina la conexión', async () => {
    const { gestionar } = armar()
    await gestionar.guardar(ESTACA, CREDENCIALES, ACTOR)
    await gestionar.desconectar(ESTACA, ACTOR)
    expect((await gestionar.estado(ESTACA)).conectado).toBe(false)
  })
})

describe('SincronizarTarjeta', () => {
  async function conListas() {
    const ctx = armar()
    await ctx.gestionar.guardar(null, { ...CREDENCIALES, listTodoId: 'L-TODO', listDoingId: 'L-DOING', listDoneId: 'L-DONE' }, ACTOR)
    return ctx
  }

  it('elige la lista según el estado de la tarea', async () => {
    const { sincronizar, cliente } = await conListas()
    await sincronizar.sincronizarTarea({ ...TAREA, estado: 'Pendiente' })
    await sincronizar.sincronizarTarea({ ...TAREA, estado: 'En Revisión' })
    await sincronizar.sincronizarTarea({ ...TAREA, estado: 'Completada' })
    expect(cliente.llamadas.map((l) => l.datos.listaId)).toEqual(['L-TODO', 'L-DOING', 'L-DONE'])
  })

  it('actualiza la tarjeta existente en lugar de crear otra', async () => {
    const { sincronizar, cliente } = await conListas()
    const tarjeta = await sincronizar.sincronizarTarea({ ...TAREA, tarjetaId: 'card-7' })
    expect(cliente.llamadas[0].tarjetaId).toBe('card-7')
    expect(tarjeta.id).toBe('card-7')
  })

  it('prefiere la conexión de la Estaca y cae a la del Centro', async () => {
    const { sincronizar, gestionar, cliente } = await conListas()
    await gestionar.guardar(ESTACA, { apiKey: 'otra', token: 'otro', listTodoId: 'L-ESTACA' }, ACTOR)
    await sincronizar.sincronizarTarea({ ...TAREA, estacaId: ESTACA })
    await sincronizar.sincronizarTarea({ ...TAREA, estacaId: '22222222-2222-4222-8222-222222222222' })
    expect(cliente.llamadas.map((l) => l.datos.listaId)).toEqual(['L-ESTACA', 'L-TODO'])
    expect(cliente.llamadas[0].credenciales.apiKey).toBe('otra')
  })

  it('no inventa éxito: sin lista configurada lanza IntegracionNoConfigurada', async () => {
    const { sincronizar, gestionar, cliente } = armar()
    await expect(sincronizar.sincronizarTarea(TAREA)).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    await gestionar.guardar(null, CREDENCIALES, ACTOR)
    await expect(sincronizar.sincronizarTarea(TAREA)).rejects.toBeInstanceOf(IntegracionNoConfigurada)
    expect(cliente.llamadas).toHaveLength(0)
  })
})
