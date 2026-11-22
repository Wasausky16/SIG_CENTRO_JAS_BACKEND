import 'reflect-metadata'
import { eq } from 'drizzle-orm'
import { agreements, assistantRuns, leaderAssignments, leadershipPositions, meetings, people, stakes, users } from '../../src/database/schema'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { AsistenteDrizzleRepository } from '../../src/modules/asistente/infrastructure/asistente.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new AsistenteDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-AA', name: 'Estaca sintética A' }, { code: 'TEST-AB', name: 'Estaca sintética B' }
  ]).returning()
  const [cargoCentro, cargoEstaca] = await base.db.insert(leadershipPositions).values([
    { name: `Cargo de Centro sintético ${crypto.randomUUID()}`, scope: 'centro' },
    { name: `Cargo de Estaca sintético ${crypto.randomUUID()}`, scope: 'estaca' }
  ]).returning()
  const [ana, luis, bea, inactiva, anonima] = await base.db.insert(people).values([
    { fullName: 'Ana Sintética', stakeId: a.id },
    { fullName: 'Luis Sintético', stakeId: a.id },
    { fullName: 'Bea Sintética', stakeId: b.id },
    { fullName: 'Persona inactiva', stakeId: a.id, isActive: false },
    { fullName: 'Persona anonimizada', stakeId: a.id, anonymizedAt: new Date() }
  ]).returning()
  await base.db.insert(leaderAssignments).values([
    { personId: ana.id, positionId: cargoCentro.id },
    { personId: bea.id, positionId: cargoCentro.id },
    { personId: inactiva.id, positionId: cargoCentro.id },
    { personId: anonima.id, positionId: cargoCentro.id },
    // Luis solo tiene un cargo de Estaca: no integra la Presidencia.
    { personId: luis.id, positionId: cargoEstaca.id }
  ])
  const [usuario, otroUsuario] = await base.db.insert(users).values([
    { email: 'asistente@example.test', displayName: 'Usuario sintético', passwordHash: 'hash', role: 'admin', personId: ana.id },
    { email: 'otro@example.test', displayName: 'Otro usuario', passwordHash: 'hash', role: 'admin' }
  ]).returning()
  const [reunionA, reunionB, centro, antigua] = await base.db.insert(meetings).values([
    { title: 'Consejo de A', startsAt: new Date('2026-11-15T15:00:00Z'), stakeId: a.id },
    { title: 'Consejo de B', startsAt: new Date('2026-11-15T15:00:00Z'), stakeId: b.id },
    { title: 'Consejo del Centro', startsAt: new Date('2026-11-08T15:00:00Z'), stakeId: null },
    { title: 'Reunión antigua', startsAt: new Date('2026-05-01T15:00:00Z'), stakeId: a.id }
  ]).returning()
  const [acA, acB, acCentro, acAntiguo, acSinResponsable] = await base.db.insert(agreements).values([
    { meetingId: reunionA.id, text: 'Enviar el informe', responsiblePersonId: ana.id, deadline: '2026-11-20' },
    { meetingId: reunionB.id, text: 'Acuerdo de otra Estaca', responsiblePersonId: bea.id },
    { meetingId: centro.id, text: 'Acuerdo del Centro', responsiblePersonId: ana.id, status: 'Cumplido' },
    { meetingId: antigua.id, text: 'Acuerdo muy antiguo', responsiblePersonId: ana.id },
    { meetingId: reunionA.id, text: 'Acuerdo sin responsable' }
  ]).returning()
  return { a, b, ana, luis, bea, usuario, otroUsuario, reunionA, reunionB, centro, acA, acB, acCentro, acAntiguo, acSinResponsable,
    alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

const nueva = (usuarioId: string, reunionId: string | null, extra: object = {}) => ({ usuarioId, tipo: 'minuta' as const, reunionId, modelo: 'claude-opus-5-5',
  estado: 'ok' as const, tokensEntrada: 1000, tokensSalida: 500, tokensCacheLectura: 0, tokensCacheEscritura: 0,
  costoUsd: 0.014, duracionMs: 1200, acuerdosPropuestos: 3, ...extra })

describe('AsistenteDrizzleRepository (PostgreSQL)', () => {
  it('lista como integrantes solo a personas activas con cargo de Centro y respeta la Estaca de la reunión', async () => {
    const t = await datos()
    expect((await repo.integrantes(t.a.id)).map((p) => p.nombre)).toEqual(['Ana Sintética'])
    expect((await repo.integrantes(null)).map((p) => p.nombre)).toEqual(['Ana Sintética', 'Bea Sintética'])
  })

  it('muestra la reunión solo dentro del alcance del usuario', async () => {
    const t = await datos()
    expect(await repo.reunionVisible(t.reunionA.id, t.alcanceA)).toMatchObject({ id: t.reunionA.id, titulo: 'Consejo de A', estacaId: t.a.id })
    expect(await repo.reunionVisible(t.centro.id, t.alcanceA)).toMatchObject({ estacaId: null })
    expect(await repo.reunionVisible(t.reunionB.id, t.alcanceA)).toBeNull()
    expect(await repo.reunionVisible(t.reunionA.id, { kind: 'none' })).toBeNull()
    expect(await repo.reunionVisible(t.reunionB.id, todo)).not.toBeNull()
  })

  it('cuenta análisis por usuario desde una fecha y suma el gasto con decimales exactos', async () => {
    const t = await datos()
    await repo.registrarEjecucion(nueva(t.usuario.id, t.reunionA.id))
    await repo.registrarEjecucion(nueva(t.usuario.id, t.reunionA.id, { costoUsd: 0.000123 }))
    await repo.registrarEjecucion(nueva(t.otroUsuario.id, t.reunionB.id, { costoUsd: 1 }))
    const ayer = new Date(Date.now() - 86_400_000)
    const manana = new Date(Date.now() + 86_400_000)
    expect(await repo.contarEjecuciones(t.usuario.id, ayer, 'minuta')).toBe(2)
    expect(await repo.contarEjecuciones(t.usuario.id, manana, 'minuta')).toBe(0)
    expect(await repo.contarEjecuciones(t.otroUsuario.id, ayer, 'minuta')).toBe(1)
    expect(await repo.gastoEstimadoUsd(ayer)).toBeCloseTo(1.014123, 6)
    expect(await repo.gastoEstimadoUsd(manana)).toBe(0)
  })

  it('cada tipo de uso tiene su propia cuenta, el chat no necesita reunión y el gasto suma todos', async () => {
    const t = await datos()
    await repo.registrarEjecucion(nueva(t.usuario.id, t.reunionA.id))
    await repo.registrarEjecucion(nueva(t.usuario.id, null, { tipo: 'chat', costoUsd: 0.002 }))
    await repo.registrarEjecucion(nueva(t.usuario.id, null, { tipo: 'chat', costoUsd: 0.003 }))
    const ayer = new Date(Date.now() - 86_400_000)
    expect(await repo.contarEjecuciones(t.usuario.id, ayer, 'minuta')).toBe(1)
    expect(await repo.contarEjecuciones(t.usuario.id, ayer, 'chat')).toBe(2)
    expect(await repo.gastoEstimadoUsd(ayer)).toBeCloseTo(0.019, 6)
  })

  it('el registro de uso no guarda texto de minutas ni de acuerdos', async () => {
    const t = await datos()
    const id = await repo.registrarEjecucion(nueva(t.usuario.id, t.reunionA.id))
    const [fila] = await base.db.select().from(assistantRuns).where(eq(assistantRuns.id, id))
    expect(Object.keys(fila).sort()).toEqual(['acceptedCount', 'cacheReadTokens', 'cacheWriteTokens', 'createdAt', 'discardedCount',
      'durationMs', 'editedCount', 'estimatedCostUsd', 'id', 'inputTokens', 'kind', 'meetingId', 'model', 'outputTokens', 'proposedCount',
      'reviewedAt', 'status', 'userId'])
    expect(fila).toMatchObject({ status: 'ok', proposedCount: 3, estimatedCostUsd: '0.014000', acceptedCount: null })
  })

  it('solo quien hizo el análisis registra su revisión', async () => {
    const t = await datos()
    const id = await repo.registrarEjecucion(nueva(t.usuario.id, t.reunionA.id))
    expect(await repo.registrarRevision(id, t.otroUsuario.id, { aceptados: 1, editados: 0, descartados: 0 })).toBe(false)
    expect(await repo.registrarRevision(crypto.randomUUID(), t.usuario.id, { aceptados: 1, editados: 0, descartados: 0 })).toBe(false)
    expect(await repo.registrarRevision(id, t.usuario.id, { aceptados: 2, editados: 1, descartados: 0 })).toBe(true)
    const [fila] = await base.db.select().from(assistantRuns).where(eq(assistantRuns.id, id))
    expect(fila).toMatchObject({ acceptedCount: 2, editedCount: 1, discardedCount: 0 })
    expect(fila.reviewedAt).toBeInstanceOf(Date)
  })

  it('el seguimiento respeta el alcance, la ventana de tiempo y trae el nombre del responsable', async () => {
    const t = await datos()
    const desde = new Date('2026-09-20T00:00:00Z')
    const deA = await repo.acuerdosParaSeguimiento(t.alcanceA, desde)
    expect(deA.map((x) => x.acuerdoId).sort()).toEqual([t.acA.id, t.acCentro.id, t.acSinResponsable.id].sort())
    expect(deA.find((x) => x.acuerdoId === t.acA.id)).toMatchObject({ reunionTitulo: 'Consejo de A', responsableNombre: 'Ana Sintética',
      plazo: '2026-11-20', estado: 'Pendiente' })
    expect(deA.find((x) => x.acuerdoId === t.acSinResponsable.id)).toMatchObject({ responsableId: null, responsableNombre: null })
    expect((await repo.acuerdosParaSeguimiento(todo, desde)).map((x) => x.acuerdoId)).toContain(t.acB.id)
    expect(await repo.acuerdosParaSeguimiento({ kind: 'none' }, desde)).toEqual([])
    // Con una ventana amplia aparece el acuerdo antiguo; con la de 60 días no.
    expect((await repo.acuerdosParaSeguimiento(todo, new Date('2026-01-01T00:00:00Z'))).map((x) => x.acuerdoId)).toContain(t.acAntiguo.id)
    expect(deA.map((x) => x.acuerdoId)).not.toContain(t.acAntiguo.id)
  })

  it('encuentra la persona vinculada a una cuenta', async () => {
    const t = await datos()
    expect(await repo.personaDeUsuario(t.usuario.id)).toBe(t.ana.id)
    expect(await repo.personaDeUsuario(t.otroUsuario.id)).toBeNull()
    expect(await repo.personaDeUsuario(crypto.randomUUID())).toBeNull()
  })
})
