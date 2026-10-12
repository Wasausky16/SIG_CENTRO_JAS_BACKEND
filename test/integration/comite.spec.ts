import 'reflect-metadata'
import { count, eq } from 'drizzle-orm'
import { auditLog, leadershipPositions, people, stakes, users } from '../../src/database/schema'
import { GestionarComite } from '../../src/modules/personas/application/gestionar-comite.use-case'
import { ComiteDrizzleRepository } from '../../src/modules/personas/infrastructure/comite.drizzle.repository'
import { CargoOcupado } from '../../src/modules/personas/domain/comite'
import { PersonaDrizzleRepository } from '../../src/modules/personas/infrastructure/persona.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new ComiteDrizzleRepository(base.db)
const gestionar = new GestionarComite(repo)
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
    { fullName: 'Líder sintético A', documentNumberEncrypted: 'cifrado-a',
      documentNumberHash: 'indice-a', stakeId: a.id },
    { fullName: 'Líder sintético B', documentNumberEncrypted: 'cifrado-b',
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
  const legado = new PersonaDrizzleRepository(base.db)
  await expect(legado.agregarCargo(pa.id, { positionId: posicion.id, estacaId: a.id,
    barrioId: null, iniciaEn: null, terminaEn: null, activo: true }, actor.id))
    .rejects.toBeInstanceOf(CargoOcupado)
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
