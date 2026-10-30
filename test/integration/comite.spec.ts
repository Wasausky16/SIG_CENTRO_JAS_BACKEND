import 'reflect-metadata'
import { count, eq } from 'drizzle-orm'
import { auditLog, leadershipPositions, people, stakes, users } from '../../src/database/schema'
import { GestionarComite } from '../../src/modules/personas/application/gestionar-comite.use-case'
import { ComiteDrizzleRepository } from '../../src/modules/personas/infrastructure/comite.drizzle.repository'
import { CargoOcupado, DocumentoNoPermitido, DocumentoRequerido } from '../../src/modules/personas/domain/comite'
import { PersonaDuplicada } from '../../src/modules/personas/domain/persona'
import { AesDocumentProtector } from '../../src/modules/proteccion-datos/infrastructure/aes-document-protector'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const protector = new AesDocumentProtector({ APP_ENCRYPTION_KEY: 'd'.repeat(32), DOCUMENT_PEPPER: 'e'.repeat(32) })
const repo = new ComiteDrizzleRepository(base.db)
const gestionar = new GestionarComite(repo, protector)
const todo = { kind: 'all' } as const
beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

it('filtra por Estaca en SQL, pagina, protege DNI y audita altas, cambios y bajas', async () => {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'COM-A', name: 'Estaca sintética A' }, { code: 'COM-B', name: 'Estaca sintética B' }
  ]).returning()
  const [actor] = await base.db.insert(users).values({ email: 'comite@example.test',
    displayName: 'Actor sintético', passwordHash: 'hash', role: 'admin' }).returning()
  const [pa, pb] = await base.db.insert(people).values([
    { fullName: 'Líder sintético A', documentType: 'DNI', documentNumberEncrypted: 'cifrado-a',
      documentNumberHash: 'indice-a', stakeId: a.id },
    { fullName: 'Líder sintético B', documentType: 'DNI', documentNumberEncrypted: 'cifrado-b',
      documentNumberHash: 'indice-b', stakeId: b.id }
  ]).returning()
  const [posicion] = await base.db.insert(leadershipPositions).values({
    name: `Cargo sintético exclusivo ${crypto.randomUUID()}`, scope: 'estaca', isExclusive: true
  }).returning()
  const datos = (personaId: string, estacaId: string) => ({ personaId, estacaId,
    positionId: posicion.id, barrioId: null, iniciaEn: '2026-10-01', terminaEn: null, activo: true })
  await expect(gestionar.crear(datos(pa.id, a.id), crypto.randomUUID(), todo)).rejects.toThrow()
  expect((await gestionar.listar({ page: 1, limit: 10 }, todo)).total).toBe(0)
  const cargoA = await gestionar.crear(datos(pa.id, a.id), actor.id, todo)
  const cargoB = await gestionar.crear(datos(pb.id, b.id), actor.id, todo)
  await expect(gestionar.crear(datos(pa.id, a.id), actor.id, todo)).rejects.toBeInstanceOf(CargoOcupado)
  const scopeA = { kind: 'stake', stakeId: a.id } as const
  const lista = await gestionar.listar({ q: 'sintético', cargo: posicion.id,
    activo: true, page: 1, limit: 1 }, scopeA)
  expect(lista.total).toBe(1)
  expect(lista.items.map((item) => item.id)).toEqual([cargoA.id])
  expect(JSON.stringify(lista)).not.toContain('cifrado-a')
  expect(JSON.stringify(lista)).not.toContain('indice-a')
  expect((await gestionar.listar({ page: 1, limit: 10 }, { kind: 'none' })).total).toBe(0)
  expect(await repo.cargo(cargoB.id, scopeA)).toBeNull()
  await expect(gestionar.editar(cargoB.id, { activo: false }, actor.id, scopeA)).rejects.toThrow()
  await gestionar.editar(cargoA.id, { terminaEn: '2026-10-12' }, actor.id, todo)
  await gestionar.desactivar(cargoA.id, actor.id, todo)
  expect((await repo.cargo(cargoA.id, todo))?.activo).toBe(false)
  const [eventos] = await base.db.select({ total: count() }).from(auditLog)
    .where(eq(auditLog.entity, 'cargo'))
  expect(eventos.total).toBe(4)
})

it('la Presidencia es la única con documento: se exige al asignar, se protege y se borra al salir', async () => {
  const [estaca] = await base.db.insert(stakes).values({ code: 'PRE-A', name: 'Estaca sintética P' }).returning()
  const [actor] = await base.db.insert(users).values({ email: 'presidencia@example.test',
    displayName: 'Actor sintético', passwordHash: 'hash', role: 'admin' }).returning()
  const [ana, beto] = await base.db.insert(people).values([
    { fullName: 'Ana sintética', stakeId: estaca.id }, { fullName: 'Beto sintético', stakeId: estaca.id }
  ]).returning()
  const [centro, deEstaca] = await base.db.insert(leadershipPositions).values([
    { name: `Cargo de Centro sintético ${crypto.randomUUID()}`, scope: 'centro' },
    { name: `Cargo de Estaca sintético ${crypto.randomUUID()}`, scope: 'estaca' }
  ]).returning()
  const cargo = (personaId: string, extra = {}) => ({ personaId, positionId: centro.id, estacaId: null,
    barrioId: null, iniciaEn: null, terminaEn: null, activo: true, ...extra })
  const documentoDe = async (id: string) => (await base.db.select({ hash: people.documentNumberHash,
    cifrado: people.documentNumberEncrypted, tipo: people.documentType }).from(people).where(eq(people.id, id)))[0]

  await expect(gestionar.crear(cargo(ana.id), actor.id, todo)).rejects.toBeInstanceOf(DocumentoRequerido)
  await expect(gestionar.crear({ ...cargo(ana.id), positionId: deEstaca.id, estacaId: estaca.id, dni: '90000001' },
    actor.id, todo)).rejects.toBeInstanceOf(DocumentoNoPermitido)
  expect(await documentoDe(ana.id)).toEqual({ hash: null, cifrado: null, tipo: null })

  const cargoAna = await gestionar.crear({ ...cargo(ana.id), dni: '90000001' }, actor.id, todo)
  const guardado = await documentoDe(ana.id)
  expect(guardado.tipo).toBe('DNI')
  expect(guardado.cifrado).toMatch(/^v1:/)
  expect(guardado.cifrado).not.toContain('90000001')
  expect(guardado.hash).toBe(protector.blindIndex('90000001', 'DNI'))

  // El mismo documento en otra persona se rechaza y no deja el cargo a medias.
  await expect(gestionar.crear({ ...cargo(beto.id), dni: '90000001' }, actor.id, todo))
    .rejects.toBeInstanceOf(PersonaDuplicada)
  expect((await gestionar.listar({ page: 1, limit: 10 }, todo)).total).toBe(1)
  expect(await documentoDe(beto.id)).toEqual({ hash: null, cifrado: null, tipo: null })

  // Un segundo cargo de Centro no exige repetir el documento, y al salir del primero lo conserva.
  const segundo = await gestionar.crear(cargo(ana.id), actor.id, todo)
  await gestionar.desactivar(cargoAna.id, actor.id, todo)
  expect((await documentoDe(ana.id)).hash).not.toBeNull()

  // Al quedarse sin cargos activos de Centro, su documento se borra y queda auditado.
  await gestionar.desactivar(segundo.id, actor.id, todo)
  expect(await documentoDe(ana.id)).toEqual({ hash: null, cifrado: null, tipo: null })
  const acciones = (await base.db.select({ accion: auditLog.action }).from(auditLog)
    .where(eq(auditLog.entity, 'persona'))).map((f) => f.accion)
  expect(acciones.filter((a) => a === 'persona.documento.registrado')).toHaveLength(1)
  expect(acciones.filter((a) => a === 'persona.documento.eliminado')).toHaveLength(1)

  // Un cargo inactivo no exige documento (se puede registrar el historial).
  await expect(gestionar.crear(cargo(beto.id, { activo: false }), actor.id, todo)).resolves.toBeDefined()
})
