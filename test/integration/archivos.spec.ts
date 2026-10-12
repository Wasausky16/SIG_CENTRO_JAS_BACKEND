import 'reflect-metadata'
import { people, stakes, users } from '../../src/database/schema'
import { FotosPersonaDrizzleRepository } from '../../src/modules/archivos/infrastructure/fotos-persona.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new FotosPersonaDrizzleRepository(base.db)
beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

it('filtra fotos en PostgreSQL por Estaca y condiciona el cambio a la clave anterior', async () => {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'FOTO-A', name: 'Estaca sintética A' },
    { code: 'FOTO-B', name: 'Estaca sintética B' }
  ]).returning()
  const [pa, pb] = await base.db.insert(people).values([
    { fullName: 'Persona sintética A', documentNumberEncrypted: 'cifrado-a',
      documentNumberHash: 'indice-a', stakeId: a.id },
    { fullName: 'Persona sintética B', documentNumberEncrypted: 'cifrado-b',
      documentNumberHash: 'indice-b', stakeId: b.id }
  ]).returning()
  const [actor] = await base.db.insert(users).values({ email: 'foto@example.test',
    displayName: 'Actor sintético', passwordHash: 'hash', role: 'voluntario',
    stakeId: a.id, personId: pa.id }).returning()
  const scope = { kind: 'stake', stakeId: a.id } as const
  expect(await repo.personaDeUsuario(actor.id)).toBe(pa.id)
  expect(await repo.buscar(pb.id, scope)).toBeNull()
  expect(await repo.cambiar(pb.id, scope, null, 'externo')).toBe(false)
  expect(await repo.buscar(pa.id, scope)).toEqual({ estacaId: a.id, clave: null })
  const clave = `${crypto.randomUUID()}.png`
  expect(await repo.cambiar(pa.id, scope, null, clave)).toBe(true)
  expect(await repo.cambiar(pa.id, scope, null, 'otra')).toBe(false)
  expect((await repo.buscar(pa.id, scope))?.clave).toBe(clave)
  expect(await repo.cambiar(pa.id, scope, clave, null)).toBe(true)
  expect((await repo.buscar(pa.id, scope))?.clave).toBeNull()
  expect(await repo.buscar(pa.id, { kind: 'none' })).toBeNull()
})
