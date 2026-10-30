import 'reflect-metadata'
import {
  activities, attendance, financialTransactions, participantProfiles, people, stakes, users, wards
} from '../../src/database/schema'
import { scopeOf } from '../../src/modules/auth/domain/auth.domain'
import { ConsultarPanel } from '../../src/modules/dashboard/application/consultar-panel.use-case'
import { PanelDrizzleRepository } from '../../src/modules/dashboard/infrastructure/panel.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const panel = new ConsultarPanel(new PanelDrizzleRepository(base.db))
const total = { kind: 'all' } as const

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-A', name: 'Estaca sintética A' }, { code: 'TEST-B', name: 'Estaca sintética B' }
  ]).returning()
  const [barrioA, barrioB] = await base.db.insert(wards).values([
    { stakeId: a.id, name: 'Barrio sintético A' }, { stakeId: b.id, name: 'Barrio sintético B' }
  ]).returning()
  const [usuarioA] = await base.db.insert(users).values([
    { email: 'a@example.test', displayName: 'Usuario sintético A', passwordHash: 'hash', role: 'coordinador', stakeId: a.id }
  ]).returning()
  const [personaA, personaB] = await base.db.insert(people).values([
    { fullName: 'Persona sintética A',
      stakeId: a.id, wardId: barrioA.id },
    { fullName: 'Persona sintética B',
      stakeId: b.id, wardId: barrioB.id }
  ]).returning()
  await base.db.insert(participantProfiles).values([
    { personId: personaA.id }, { personId: personaB.id }
  ])
  const [actA, actB] = await base.db.insert(activities).values([
    { code: 'ACT-2026-001', title: 'Actividad sintética A', stakeId: a.id, status: 'En Curso',
      budgetEstimated: '100.00', targetAttendance: 10, startDate: '2026-10-01' },
    { code: 'ACT-2026-002', title: 'Actividad sintética B', stakeId: b.id, status: 'Planificada',
      budgetEstimated: '50.00', targetAttendance: 4, startDate: '2026-10-02' }
  ]).returning()
  await base.db.insert(attendance).values([
    { activityId: actA.id, personId: personaA.id, sessionDate: '2026-10-01', status: 'Presente' },
    { activityId: actB.id, personId: personaB.id, sessionDate: '2026-10-02', status: 'Presente' }
  ])
  const hoy = new Date().toISOString().slice(0, 10)
  await base.db.insert(financialTransactions).values([
    { type: 'Ingreso', amount: '300.00', occurredOn: hoy, description: 'Ingreso sintético A',
      stakeId: a.id, paymentMethod: 'Efectivo' },
    { type: 'Egreso', amount: '120.50', occurredOn: hoy, description: 'Egreso sintético A',
      stakeId: a.id, activityId: actA.id, paymentMethod: 'Efectivo' },
    { type: 'Egreso', amount: '70.00', occurredOn: hoy, description: 'Egreso sintético B',
      stakeId: b.id, activityId: actB.id, paymentMethod: 'Efectivo' }
  ])
  return { a, b, actA, actB, alcanceA: scopeOf(usuarioA) }
}

it('el resumen del Centro suma todo y el de una Estaca solo lo suyo', async () => {
  const d = await datos()
  const centro = await panel.resumen(total, true)
  expect(centro.personas).toEqual({ total: 2, participantesActivos: 2, voluntariosActivos: 0 })
  expect(centro.actividades).toMatchObject({ total: 2, enCurso: 1 })
  expect(centro.asistencia).toMatchObject({ registros: 2, presentes: 2 })
  expect(centro.finanzas).toMatchObject({ ingresos: '300.00', egresos: '190.50', balance: '109.50' })
  expect(centro.finanzas?.mensual).toHaveLength(6)

  const propio = await panel.resumen(d.alcanceA, true)
  expect(propio.personas.total).toBe(1)
  expect(propio.actividades.total).toBe(1)
  expect(propio.asistencia.registros).toBe(1)
  expect(propio.finanzas).toMatchObject({ ingresos: '300.00', egresos: '120.50', balance: '179.50' })
})

it('resume la asistencia por la Estaca de cada participante e incluye las Estacas sin registros', async () => {
  const d = await datos()
  const [vacia] = await base.db.insert(stakes).values({ code: 'DASH-C', name: 'Estaca sintética C' }).returning()
  const [otraPersonaA] = await base.db.insert(people).values({ fullName: 'Persona sintética A2', stakeId: d.a.id }).returning()
  await base.db.insert(participantProfiles).values({ personId: otraPersonaA.id })
  await base.db.insert(attendance).values({ activityId: d.actA.id, personId: otraPersonaA.id,
    sessionDate: '2026-10-01', status: 'Ausente', confirmed: true })
  const centro = (await panel.resumen(total, false)).asistenciaPorEstaca
  expect(centro).toEqual([
    { estacaId: d.a.id, estaca: 'Estaca sintética A', registros: 2, presentes: 1, confirmaron: 1, porcentaje: 50 },
    { estacaId: d.b.id, estaca: 'Estaca sintética B', registros: 1, presentes: 1, confirmaron: 0, porcentaje: 100 },
    { estacaId: vacia.id, estaca: 'Estaca sintética C', registros: 0, presentes: 0, confirmaron: 0, porcentaje: 0 }
  ])
  // Una Estaca solo ve la suya.
  expect((await panel.resumen(d.alcanceA, false)).asistenciaPorEstaca.map((e) => e.estaca)).toEqual(['Estaca sintética A'])
  expect((await panel.resumen({ kind: 'none' }, false)).asistenciaPorEstaca).toEqual([])
})

it('sin permiso de finanzas el panel no incluye montos', async () => {
  await datos()
  expect((await panel.resumen(total, false)).finanzas).toBeNull()
})

it('un rol de Estaca sin Estaca no ve nada (falla cerrado)', async () => {
  await datos()
  const vacio = await panel.resumen({ kind: 'none' }, true)
  expect(vacio.personas.total).toBe(0)
  expect(vacio.actividades.total).toBe(0)
  expect(vacio.finanzas).toMatchObject({ ingresos: '0.00', egresos: '0.00' })
})

it('la plantilla calcula gastado real, tasa, calificación y totales', async () => {
  const d = await datos()
  const r = await panel.plantilla(total, 1, 10)
  const a = r.items.find((x) => x.id === d.actA.id)!
  expect(a).toMatchObject({ presupuestoEstimado: '100.00', gastado: '120.50', saldo: '-20.50',
    asistentesMeta: 10, asistentesReales: 1, tasaAsistencia: 10, calificacion: 'Sobregiro',
    costoPorAsistente: '120.50' })
  const b = r.items.find((x) => x.id === d.actB.id)!
  expect(b).toMatchObject({ gastado: '70.00', saldo: '-20.00', calificacion: 'Sobregiro' })
  expect(r.totales).toMatchObject({ presupuesto: '150.00', gastado: '190.50', saldo: '-40.50',
    asistentesMeta: 14, asistentesReales: 2 })
  const propia = await panel.plantilla(d.alcanceA, 1, 10)
  expect(propia.items.map((x) => x.id)).toEqual([d.actA.id])
  expect(propia.totales.gastado).toBe('120.50')
})

it('el CSV de la plantilla neutraliza fórmulas y respeta el alcance', async () => {
  const d = await datos()
  await base.db.insert(activities).values({ code: 'ACT-2026-003', title: '=HYPERLINK("http://x")',
    stakeId: d.a.id, budgetEstimated: '10.00' })
  const csv = await panel.exportar(d.alcanceA)
  expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`)
  expect(csv).not.toContain('Actividad sintética B')
  expect(csv).toContain('"-20.50"')
  expect(csv.split('\r\n')[0]).toContain('"Código"')
})
