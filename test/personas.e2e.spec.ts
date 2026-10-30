import 'reflect-metadata'
import { Test } from '@nestjs/testing'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { AppModule } from '../src/app.module'
import { configureApp } from '../src/bootstrap'
import { PasswordHasher, SessionRepository, UserRepository } from '../src/modules/auth/application/ports/auth.ports'
import type { UserRole } from '../src/modules/auth/domain/auth.domain'
import { BcryptPasswordHasher } from '../src/modules/auth/infrastructure/security.adapters'
import { DocumentProtector } from '../src/modules/proteccion-datos/application/ports/document-protector'
import { PersonaRepository } from '../src/modules/personas/application/ports/persona.repository'
import { GestionarPersonas } from '../src/modules/personas/application/gestionar-personas.use-case'
import { InMemorySessions, InMemoryUsers } from './support/in-memory-auth'
import { PersonasEnMemoria } from './support/in-memory-personas'
import { AuditLogRepository } from '../src/modules/auditoria/application/ports/audit-log'
import { InMemoryAuditRepository } from './support/in-memory-audit'
import { ComiteRepository } from '../src/modules/personas/application/ports/comite.repository'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const BARRIO_A = '33333333-3333-4333-8333-333333333333'
const BARRIO_B = '44444444-4444-4444-8444-444444444444'
const AREA = '55555555-5555-4555-8555-555555555555'
const OTRA_AREA = '66666666-6666-4666-8666-666666666666'
const CARGO = '77777777-7777-4777-8777-777777777777'
const ORIGEN = 'http://localhost:4000'
const CLAVE = 'clave-sintetica-segura-1'

describe('personas (HTTP)', () => {
  let app: NestFastifyApplication
  const usuarios = new InMemoryUsers()
  const sesiones = new InMemorySessions()
  const hasher = new BcryptPasswordHasher(4)
  const personas = new PersonasEnMemoria()
  const audit = new InMemoryAuditRepository()
  const comite = {
    listar: jest.fn(async () => ({ items: [], total: 0 })),
    posiciones: jest.fn(async () => []),
    posicion: jest.fn(async (posicionId: string) => posicionId === CARGO
      ? { id: CARGO, nombre: 'Cargo sintético', alcance: 'estaca', exclusiva: false } : null),
    persona: jest.fn(async () => ({ estacaId: A, activo: true, tieneDocumento: false })),
    cargo: jest.fn(async () => null),
    barrioValido: jest.fn(async () => true),
    crear: jest.fn(async (datos: { personaId: string; positionId: string; estacaId: string }) => ({
      id: CARGO, nombreCompleto: 'Persona sintética', cargo: 'Cargo sintético',
      barrioId: null, iniciaEn: null, terminaEn: null, activo: true, ...datos
    })),
    editar: jest.fn(async () => null)
  }
  const cookies: Record<string, string> = {}
  const ids: Record<string, string> = {}

  const pedir = (method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', url: string,
    cookie?: string, payload?: object) => app.inject({
      method, url, headers: { origin: ORIGEN, ...(cookie ? { cookie } : {}) }, payload
    })
  let secuencia = 0
  const crear = (nombreCompleto: string, estacaId = A, barrioId: string | null = BARRIO_A) => ({
    nombreCompleto, estacaId, barrioId, telefono: `90000${String(++secuencia).padStart(4, '0')}`,
    correo: 'persona@example.test'
  })
  const sinSecretos = (body: string) => {
    expect(body).not.toMatch(/documentoCifrado|passwordHash|dniCifrado|dniIndice/)
    expect(body).not.toMatch(/\b1000000[1-5]\b/)
  }

  beforeAll(async () => {
    personas.estacas.add(A); personas.estacas.add(B)
    personas.barrios.set(BARRIO_A, A); personas.barrios.set(BARRIO_B, B)
    personas.areas.add(AREA)
    personas.posiciones.add(CARGO)
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(UserRepository).useValue(usuarios)
      .overrideProvider(SessionRepository).useValue(sesiones)
      .overrideProvider(PasswordHasher).useValue(hasher)
      .overrideProvider(PersonaRepository).useValue(personas)
      .overrideProvider(ComiteRepository).useValue(comite)
      .overrideProvider(AuditLogRepository).useValue(audit)
      .compile()
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter())
    await configureApp(app)
    await app.init()
    await app.getHttpAdapter().getInstance().ready()
    for (const [rol, estacaId] of [
      ['admin', null], ['coordinador', A], ['voluntario', A], ['lectura', A], ['sinestaca', null]
    ] as const) {
      const role: UserRole = rol === 'sinestaca' ? 'lectura' : rol
      const usuario = await usuarios.create({ email: `${rol}@example.test`, displayName: rol,
        role, passwordHash: await hasher.hash(CLAVE), mustChangePassword: false })
      usuario.stakeId = estacaId
      ids[rol] = usuario.id
      const login = await pedir('POST', '/api/v1/auth/login', undefined,
        { email: usuario.email, password: CLAVE })
      cookies[rol] = String(login.headers['set-cookie']).split(';')[0]
    }
  })
  afterAll(async () => { await app.close() })

  it('protege el comité por sesión y rol, y permite lectura y creación autorizadas', async () => {
    expect((await pedir('GET', '/api/v1/comite')).statusCode).toBe(401)
    expect((await pedir('POST', '/api/v1/comite')).statusCode).toBe(401)
    expect((await pedir('GET', '/api/v1/comite', cookies.lectura)).statusCode).toBe(200)
    const datos = { personaId: A, positionId: CARGO, estacaId: A }
    expect((await pedir('POST', '/api/v1/comite', cookies.lectura, datos)).statusCode).toBe(403)
    expect((await pedir('POST', '/api/v1/comite', cookies.coordinador, datos)).statusCode).toBe(403)
    expect((await pedir('POST', '/api/v1/comite', cookies.admin, datos)).statusCode).toBe(201)
  })

  it('exige sesión, impide escrituras de lectura y permite las rutas al editor', async () => {
    const id = crypto.randomUUID()
    const rutas = [
      ['GET', '/api/v1/personas'], ['GET', `/api/v1/personas/${id}`],
      ['POST', '/api/v1/personas'], ['PATCH', `/api/v1/personas/${id}`],
      ['POST', `/api/v1/personas/${id}/desactivar`],
      ['PUT', `/api/v1/personas/${id}/perfil-participante`],
      ['PUT', `/api/v1/personas/${id}/perfil-voluntario`],
      ['DELETE', `/api/v1/personas/${id}/perfil-participante`]
    ] as const
    for (const [metodo, ruta] of rutas) {
      expect((await pedir(metodo, ruta)).statusCode).toBe(401)
      if (metodo !== 'GET') expect((await pedir(metodo, ruta, cookies.lectura)).statusCode).toBe(403)
    }
    expect((await pedir('GET', '/api/v1/personas', cookies.admin)).statusCode).toBe(200)
  })

  it('registra personas sin documento, busca por nombre y pagina', async () => {
    const uno = await pedir('POST', '/api/v1/personas', cookies.admin, crear('Persona Uno'))
    expect(uno.statusCode).toBe(201)
    sinSecretos(uno.body)
    expect(uno.json()).toMatchObject({ dni: null, tipoDocumento: null, posiblesDuplicados: [] })
    const id: string = uno.json().id
    const guardada = personas.datos.find((p) => p.id === id)!
    expect(guardada).toMatchObject({ dniCifrado: null, dniIndice: null, tipoDocumento: null })
    const dos = await pedir('POST', '/api/v1/personas', cookies.admin,
      crear('Persona Dos', B, BARRIO_B))
    expect(dos.statusCode).toBe(201)
    sinSecretos(dos.body)
    const nombre = await pedir('GET', '/api/v1/personas?q=persona&limit=1', cookies.admin)
    expect(nombre.json()).toMatchObject({ total: 2, limit: 1 })
    expect(nombre.json().items).toHaveLength(1)
    expect((await pedir('GET', '/api/v1/personas?limit=101', cookies.admin)).statusCode).toBe(400)
    expect((await pedir('GET', '/api/v1/personas/no-uuid', cookies.admin)).statusCode).toBe(400)
    expect((await pedir('GET', '/api/v1/personas', cookies.sinestaca)).json().items).toHaveLength(0)
    const fichaLectura = await pedir('GET', `/api/v1/personas/${id}`, cookies.lectura)
    sinSecretos(fichaLectura.body)
    expect(fichaLectura.json())
      .toMatchObject({ dni: null, telefono: '****', correo: '****' })
    ids.personaA = id
    ids.personaB = dos.json().id
  })

  it('limita a la Estaca propia y el voluntario solo ve su ficha', async () => {
    const a = ids.personaA; const b = ids.personaB
    expect((await pedir('GET', '/api/v1/personas', cookies.coordinador)).json().items)
      .toHaveLength(1)
    expect((await pedir('GET', `/api/v1/personas/${b}`, cookies.coordinador)).statusCode).toBe(404)
    expect((await pedir('PATCH', `/api/v1/personas/${a}`, cookies.coordinador,
      { nombreCompleto: 'Persona Propia' })).statusCode).toBe(200)
    expect((await pedir('PATCH', `/api/v1/personas/${b}`, cookies.coordinador,
      { nombreCompleto: 'Intento' })).statusCode).toBe(404)
    expect((await pedir('POST', '/api/v1/personas', cookies.coordinador,
      crear('Persona Ajena', B, BARRIO_B))).statusCode).toBe(403)
    expect((await pedir('PATCH', `/api/v1/personas/${a}`, cookies.coordinador,
      { estacaId: B, barrioId: BARRIO_B })).statusCode).toBe(403)
    personas.cuentas.set(ids.voluntario, a)
    expect((await pedir('GET', '/api/v1/personas', cookies.voluntario)).json().items).toHaveLength(1)
    expect((await pedir('GET', `/api/v1/personas/${a}`, cookies.voluntario)).statusCode).toBe(200)
    expect((await pedir('GET', `/api/v1/personas/${b}`, cookies.voluntario)).statusCode).toBe(404)
  })

  it('valida territorio, rechaza el documento en el padrón, administra perfiles y desactiva', async () => {
    const id = ids.personaA
    expect((await pedir('PATCH', `/api/v1/personas/${id}`, cookies.admin,
      { fotoClave: '../archivo-ajeno.jpg' })).statusCode).toBe(400)
    expect((await pedir('POST', '/api/v1/personas', cookies.admin,
      crear('Barrio Errado', A, BARRIO_B))).statusCode).toBe(400)
    // El documento solo se registra al asignar un cargo de la Presidencia (POST /comite).
    expect((await pedir('PATCH', `/api/v1/personas/${id}`, cookies.admin, { dni: '10000002' })).statusCode).toBe(400)
    expect((await pedir('POST', '/api/v1/personas', cookies.admin,
      { ...crear('Con Documento'), dni: '10000002' })).statusCode).toBe(400)
    const editada = await pedir('PATCH', `/api/v1/personas/${id}`, cookies.admin,
      { nombreCompleto: 'Persona Editada' })
    expect(editada.statusCode).toBe(200)
    sinSecretos(editada.body)
    expect(editada.json().dni).toBeNull()
    expect((await pedir('PUT', `/api/v1/personas/${id}/perfil-participante`, cookies.admin,
      { esMiembro: true, talentos: ['Música'] })).statusCode).toBe(200)
    expect((await pedir('PUT', `/api/v1/personas/${id}/perfil-voluntario`, cookies.admin,
      { areaId: OTRA_AREA })).statusCode).toBe(400)
    for (const invalido of [{ diasDisponibles: ['lunes', 'lunes'] }, { diasDisponibles: ['funday'] },
      { estado: 'En Pausa' }, { rolId: AREA }]) {
      expect((await pedir('PUT', `/api/v1/personas/${id}/perfil-voluntario`, cookies.admin, invalido)).statusCode).toBe(400)
    }
    const voluntario = await pedir('PUT', `/api/v1/personas/${id}/perfil-voluntario`, cookies.admin,
      { areaId: AREA, diasDisponibles: ['lunes', 'sabado'] })
    expect(voluntario.statusCode).toBe(200)
    expect(voluntario.json()).toMatchObject({ areaId: AREA, estado: 'Activo', diasDisponibles: ['lunes', 'sabado'] })
    expect(voluntario.json().ingresoEn).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(personas.reactivaciones.has(id)).toBe(false)
    // Marcar Inactivo y volver a Activo a mano reinicia el plazo de inactividad (reactivación de hoy).
    expect((await pedir('PUT', `/api/v1/personas/${id}/perfil-voluntario`, cookies.admin,
      { areaId: AREA, estado: 'Inactivo' })).json().estado).toBe('Inactivo')
    expect((await pedir('PUT', `/api/v1/personas/${id}/perfil-voluntario`, cookies.admin,
      { areaId: AREA, estado: 'Activo' })).json().estado).toBe('Activo')
    expect(personas.reactivaciones.get(id)).toBe(new Date().toISOString().slice(0, 10))
    // Los cargos se asignan solo por /comite (valida cargo, territorio y exclusividad); la ficha los lista.
    expect((await pedir('POST', '/api/v1/comite', cookies.admin,
      { personaId: id, positionId: crypto.randomUUID(), estacaId: A })).statusCode).toBe(404)
    expect((await pedir('POST', '/api/v1/comite', cookies.admin,
      { personaId: id, positionId: CARGO, estacaId: A })).statusCode).toBe(201)
    personas.asignaciones.set(id, [{ id: crypto.randomUUID(), positionId: CARGO, estacaId: A, barrioId: null,
      iniciaEn: null, terminaEn: null, activo: true }])
    const detalle = await pedir('GET', `/api/v1/personas/${id}`, cookies.admin)
    sinSecretos(detalle.body)
    expect(detalle.json()).toMatchObject({ participante: { esMiembro: true },
      voluntario: { areaId: AREA }, cargos: [{ positionId: CARGO }] })
    expect((await pedir('GET', '/api/v1/personas?perfil=participante', cookies.admin)).json().total).toBe(1)
    expect((await pedir('DELETE', `/api/v1/personas/${id}/perfil-participante`, cookies.admin)).statusCode).toBe(204)
    expect((await pedir('POST', `/api/v1/personas/${id}/desactivar`, cookies.admin)).json().activo).toBe(false)
    expect((await pedir('GET', '/api/v1/personas?activo=false', cookies.admin)).json().total).toBe(1)
    const eventos = audit.items.filter((item) => item.entityId === id)
    expect(eventos.map((item) => item.action)).toEqual([
      'persona.creada', 'persona.editada', 'persona.editada', 'persona.desactivada'
    ])
    expect(eventos[2].metadata).toEqual({ campos: ['nombreCompleto'] })
  })

  it('revela el documento solo con sesión, rol, motivo y auditoría previa', async () => {
    const ruta = `/api/v1/personas/${ids.personaA}/revelar-documento`
    const sinDocumento = await pedir('POST', ruta, cookies.admin, { motivo: 'Validación presencial de identidad' })
    expect(sinDocumento.statusCode).toBe(404)
    expect(sinDocumento.json().message).toBe('La persona no tiene documento registrado')
    // Se simula una persona de la Presidencia: el documento llega por el módulo comité, protegido.
    const protector = app.get(DocumentProtector)
    Object.assign(personas.datos.find((p) => p.id === ids.personaA)!, { tipoDocumento: 'DNI',
      dniCifrado: protector.encrypt('10000005', 'DNI'), dniIndice: protector.blindIndex('10000005', 'DNI') })
    const ficha = await pedir('GET', `/api/v1/personas/${ids.personaA}`, cookies.admin)
    sinSecretos(ficha.body)
    expect(ficha.json()).toMatchObject({ dni: '****0005', tipoDocumento: 'DNI' })
    expect(personas.datos.find((p) => p.id === ids.personaA)!.dniCifrado).toMatch(/^v1:/)
    const porDocumento = await pedir('GET', '/api/v1/personas?q=10000005', cookies.admin)
    expect(porDocumento.json().items.map((p: { id: string }) => p.id)).toEqual([ids.personaA])
    const motivo = 'Validación presencial de identidad'
    expect((await pedir('POST', ruta, undefined, { motivo })).statusCode).toBe(401)
    for (const rol of ['coordinador', 'voluntario', 'lectura']) {
      expect((await pedir('POST', ruta, cookies[rol], { motivo })).statusCode).toBe(403)
    }
    for (const invalido of [{}, { motivo: 'corto' }, { motivo: 'a'.repeat(201) },
      { motivo, dni: '10000005' }]) {
      expect((await pedir('POST', ruta, cookies.admin, invalido)).statusCode).toBe(400)
    }
    expect((await pedir('POST', `/api/v1/personas/${crypto.randomUUID()}/revelar-documento`,
      cookies.admin, { motivo })).statusCode).toBe(404)
    expect((await pedir('POST', '/api/v1/personas/no-uuid/revelar-documento',
      cookies.admin, { motivo })).statusCode).toBe(400)
    const cantidad = audit.items.length
    const respuesta = await pedir('POST', ruta, cookies.admin, { motivo })
    expect(respuesta.statusCode).toBe(200)
    expect(respuesta.headers['cache-control']).toBe('no-store')
    expect(respuesta.json()).toEqual({ documento: '10000005', tipoDocumento: 'DNI' })
    expect(audit.items).toHaveLength(cantidad + 1)
    expect(audit.items.at(-1)).toMatchObject({
      actorUserId: ids.admin, action: 'persona.documento.revelado', entity: 'persona',
      entityId: ids.personaA, metadata: { motivo }, ip: '127.0.0.1'
    })
    expect(JSON.stringify(audit.items)).not.toContain('10000005')
    audit.fallar = true
    try {
      const fallo = await pedir('POST', ruta, cookies.admin, { motivo })
      expect(fallo.statusCode).toBe(500)
      expect(fallo.body).not.toContain('10000005')
      expect(audit.items).toHaveLength(cantidad + 1)
    } finally { audit.fallar = false }
  })

  it('aplica alcance en la búsqueda y limita a 30 revelaciones por usuario por hora', async () => {
    const gestionar = app.get(GestionarPersonas)
    await expect(gestionar.revelarDocumento(ids.personaB, 'Validación de identidad', '127.0.0.1',
      { id: ids.admin, role: 'admin', stakeId: null, email: 'admin@example.test',
        displayName: 'admin', mustChangePassword: false }, { kind: 'stake', stakeId: A }))
      .rejects.toThrow('Persona no encontrada')
    const ruta = `/api/v1/personas/${ids.personaA}/revelar-documento`
    for (let i = 1; i < 30; i++) {
      expect((await pedir('POST', ruta, cookies.admin,
        { motivo: 'Validación de identidad' })).statusCode).toBe(200)
    }
    const limitada = await pedir('POST', ruta, cookies.admin, { motivo: 'Validación de identidad' })
    expect(limitada.statusCode).toBe(429)
    expect(limitada.body).not.toContain('10000005')
    expect(audit.items.filter((item) => item.action === 'persona.documento.revelado')).toHaveLength(30)
  })
  it('avisa de posibles duplicados sin bloquear el alta y sin salir del alcance', async () => {
    const original = { ...crear('Rosa Vilca Mamani'), fechaNacimiento: '2000-05-20' }
    const primera = await pedir('POST', '/api/v1/personas', cookies.admin, original)
    expect(primera.json().posiblesDuplicados).toEqual([])
    // Mismo nombre (sin importar mayúsculas) y fecha de nacimiento: aviso, pero el alta se crea.
    const mismoNombre = await pedir('POST', '/api/v1/personas', cookies.admin,
      { ...crear('ROSA VILCA MAMANI'), fechaNacimiento: '2000-05-20' })
    expect(mismoNombre.statusCode).toBe(201)
    expect(mismoNombre.json().posiblesDuplicados).toEqual([{ id: primera.json().id, nombreCompleto: 'Rosa Vilca Mamani' }])
    // Mismo celular con otro nombre: también avisa.
    const mismoCelular = await pedir('POST', '/api/v1/personas', cookies.admin,
      { ...crear('Otra Persona'), telefono: original.telefono })
    expect(mismoCelular.statusCode).toBe(201)
    expect(mismoCelular.json().posiblesDuplicados.map((d: { id: string }) => d.id))
      .toContain(primera.json().id)
    // Mismo nombre sin fecha de nacimiento ni celular coincidente: no hay aviso.
    const solonombre = await pedir('POST', '/api/v1/personas', cookies.admin, crear('Rosa Vilca Mamani'))
    expect(solonombre.json().posiblesDuplicados).toEqual([])
    // Un coordinador de otra Estaca no ve coincidencias fuera de su alcance.
    const otraEstaca = await pedir('POST', '/api/v1/personas', cookies.admin,
      { ...crear('Lucía Torres', B, BARRIO_B), telefono: '999000111' })
    expect(otraEstaca.statusCode).toBe(201)
    const dentroDeA = await pedir('POST', '/api/v1/personas', cookies.coordinador,
      { ...crear('Otra Lucía'), telefono: '999000111' })
    expect(dentroDeA.statusCode).toBe(201)
    expect(dentroDeA.json().posiblesDuplicados).toEqual([])
  })

  it('el listado trae estado de perfil, área y asistencias, y filtra por estado y barrio', async () => {
    const id = ids.personaA
    personas.participantes.set(id, { esMiembro: false, talentos: ['canto'] })
    personas.voluntarios.set(id, { areaId: AREA, estado: 'Inactivo', habilidades: null,
      diasDisponibles: null, ingresoEn: null, ultimaActividadEn: null })
    personas.asistencias.set(id, 4)

    const lista = await pedir('GET', '/api/v1/personas?perfil=participante', cookies.admin)
    expect(lista.statusCode).toBe(200)
    sinSecretos(lista.body)
    const fila = lista.json().items.find((p: { id: string }) => p.id === id)
    expect(fila).toMatchObject({
      asistencias: 4, participante: { esMiembro: false, talentos: ['canto'] },
      voluntario: { areaId: AREA, estado: 'Inactivo' }
    })

    const noMiembros = await pedir('GET', '/api/v1/personas?perfil=participante&miembro=false', cookies.admin)
    expect(noMiembros.json().items.map((p: { id: string }) => p.id)).toEqual([id])
    const sinCoincidencia = await pedir('GET', '/api/v1/personas?perfil=participante&miembro=true', cookies.admin)
    expect(sinCoincidencia.json()).toMatchObject({ items: [], total: 0 })
    const voluntarios = await pedir('GET', '/api/v1/personas?perfil=voluntario&estado=Inactivo', cookies.admin)
    expect(voluntarios.json().items.map((p: { id: string }) => p.id)).toEqual([id])
    const porArea = await pedir('GET', `/api/v1/personas?perfil=voluntario&areaId=${AREA}`, cookies.admin)
    expect(porArea.json().items.map((p: { id: string }) => p.id)).toEqual([id])
    const otraArea = await pedir('GET', `/api/v1/personas?perfil=voluntario&areaId=${OTRA_AREA}`, cookies.admin)
    expect(otraArea.json().items).toHaveLength(0)
    const porBarrio = await pedir('GET', `/api/v1/personas?perfil=participante&barrioId=${BARRIO_B}`, cookies.admin)
    expect(porBarrio.json().items).toHaveLength(0)
    expect((await pedir('GET', '/api/v1/personas?estado=Inventado', cookies.admin)).statusCode).toBe(400)
    expect((await pedir('GET', '/api/v1/personas?miembro=quizas', cookies.admin)).statusCode).toBe(400)
    expect((await pedir('GET', '/api/v1/personas?perfil=participante', undefined)).statusCode).toBe(401)
  })
})
