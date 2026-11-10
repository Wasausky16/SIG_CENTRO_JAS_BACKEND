import 'reflect-metadata'
import { activities, stakes, users } from '../../src/database/schema'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { DocumentoAsistenciaDrizzleRepository } from '../../src/modules/archivos/infrastructure/documento-asistencia.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new DocumentoAsistenciaDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-DA', name: 'Estaca sintética A' }, { code: 'TEST-DB', name: 'Estaca sintética B' }
  ]).returning()
  const [actor] = await base.db.insert(users).values({ email: `sintetico-${crypto.randomUUID()}@prueba.local`,
    displayName: 'Actor sintético', passwordHash: 'hash-sintetico', role: 'admin' }).returning()
  const [propia, ajena, centro] = await base.db.insert(activities).values([
    { code: 'ACT-2026-701', title: 'Actividad A', stakeId: a.id, startDate: '2026-10-16' },
    { code: 'ACT-2026-702', title: 'Actividad B', stakeId: b.id },
    { code: 'ACT-2026-703', title: 'Actividad del Centro', stakeId: null }
  ]).returning()
  return { propia, ajena, centro, actor, alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

const documento = (actividadId: string, extra: Partial<{ clave: string; mime: string }> = {}) => ({
  actividadId, clave: extra.clave ?? `${crypto.randomUUID()}.pdf`, nombreArchivo: 'Hoja sintética.pdf',
  mime: extra.mime ?? 'application/pdf', tamanoBytes: 1234, totalAsistentesReportados: 50, observaciones: null
})

describe('DocumentoAsistenciaDrizzleRepository (PostgreSQL)', () => {
  it('guarda y devuelve el documento con los datos de su actividad y quién lo subió', async () => {
    const t = await datos()
    const doc = await repo.crear(documento(t.propia.id), t.actor.id)
    expect(doc).toMatchObject({ actividadCodigo: 'ACT-2026-701', actividadTitulo: 'Actividad A',
      fechaActividad: '2026-10-16', subidoPor: 'Actor sintético', tipoArchivo: 'pdf', totalAsistentesReportados: 50 })
  })

  it('clasifica por tipo declarado: Excel e imagen', async () => {
    const t = await datos()
    const xlsx = await repo.crear(documento(t.propia.id, { mime: 'application/vnd.ms-excel' }), t.actor.id)
    const img = await repo.crear(documento(t.propia.id, { mime: 'image/png' }), t.actor.id)
    expect([xlsx.tipoArchivo, img.tipoArchivo]).toEqual(['excel', 'imagen'])
  })

  it('hereda el alcance de la actividad: una Estaca ve los suyos y los del Centro, no los ajenos', async () => {
    const t = await datos()
    const propio = await repo.crear(documento(t.propia.id), t.actor.id)
    const delCentro = await repo.crear(documento(t.centro.id), t.actor.id)
    const ajeno = await repo.crear(documento(t.ajena.id), t.actor.id)
    const ids = (await repo.listar({ page: 1, limit: 20 }, t.alcanceA)).items.map((d) => d.id)
    expect(ids).toEqual(expect.arrayContaining([propio.id, delCentro.id]))
    expect(ids).not.toContain(ajeno.id)
    expect(await repo.buscar(ajeno.id, t.alcanceA)).toBeNull()
    expect(await repo.estacaDeActividad(t.ajena.id, t.alcanceA)).toBeNull()
    expect(await repo.eliminar(ajeno.id, t.alcanceA)).toBe(false)
    expect((await repo.listar({ page: 1, limit: 20 }, todo)).total).toBe(3)
  })

  it('filtra por actividad y pagina', async () => {
    const t = await datos()
    await repo.crear(documento(t.propia.id), t.actor.id)
    await repo.crear(documento(t.propia.id), t.actor.id)
    await repo.crear(documento(t.centro.id), t.actor.id)
    const lista = await repo.listar({ actividadId: t.propia.id, page: 1, limit: 1 }, todo)
    expect(lista.total).toBe(2)
    expect(lista.items).toHaveLength(1)
  })

  it('elimina el registro y devuelve la clave para borrar el archivo', async () => {
    const t = await datos()
    const doc = await repo.crear(documento(t.propia.id), t.actor.id)
    const guardado = await repo.buscar(doc.id, todo)
    expect(guardado?.clave).toMatch(/\.pdf$/)
    expect(await repo.eliminar(doc.id, todo)).toBe(true)
    expect(await repo.buscar(doc.id, todo)).toBeNull()
  })

  it('actualiza total y observaciones solo dentro de su alcance', async () => {
    const t = await datos()
    const propio = await repo.crear(documento(t.propia.id), t.actor.id)
    const ajeno = await repo.crear(documento(t.ajena.id), t.actor.id)
    const editado = await repo.actualizar(propio.id, { totalAsistentesReportados: 70, observaciones: 'Nota' }, t.alcanceA)
    expect(editado).toMatchObject({ totalAsistentesReportados: 70, observaciones: 'Nota' })
    expect((await repo.actualizar(propio.id, { observaciones: null }, t.alcanceA))?.observaciones).toBeNull()
    expect(await repo.actualizar(ajeno.id, { totalAsistentesReportados: 1 }, t.alcanceA)).toBeNull()
  })
})
