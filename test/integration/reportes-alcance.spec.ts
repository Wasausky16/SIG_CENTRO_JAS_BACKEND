import 'reflect-metadata'
import {
  activities, attendance, financialTransactions, participantProfiles, people, stakes, users, wards
} from '../../src/database/schema'
import { scopeOf } from '../../src/modules/auth/domain/auth.domain'
import { ActividadDrizzleRepository } from '../../src/modules/actividades/infrastructure/actividad.drizzle.repository'
import { PersonaNoParticipante } from '../../src/modules/asistencia/domain/asistencia'
import { AsistenciaDrizzleRepository } from '../../src/modules/asistencia/infrastructure/asistencia.drizzle.repository'
import { TransaccionDrizzleRepository } from '../../src/modules/finanzas/infrastructure/transaccion.drizzle.repository'
import { PersonaDrizzleRepository } from '../../src/modules/personas/infrastructure/persona.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const actividades = new ActividadDrizzleRepository(base.db)
const asistencia = new AsistenciaDrizzleRepository(base.db)
const finanzas = new TransaccionDrizzleRepository(base.db)
const personas = new PersonaDrizzleRepository(base.db)
const total = { kind: 'all' } as const
const fecha = '2026-10-11'

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function territorio() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-A', name: 'Estaca sintética A' },
    { code: 'TEST-B', name: 'Estaca sintética B' }
  ]).returning()
  const [barrioA, barrioB] = await base.db.insert(wards).values([
    { stakeId: a.id, name: 'Barrio sintético A' },
    { stakeId: b.id, name: 'Barrio sintético B' }
  ]).returning()
  const [usuarioA, usuarioB] = await base.db.insert(users).values([
    { email: 'a@example.test', displayName: 'Usuario sintético A', passwordHash: 'hash',
      role: 'coordinador', stakeId: a.id },
    { email: 'b@example.test', displayName: 'Usuario sintético B', passwordHash: 'hash',
      role: 'coordinador', stakeId: b.id }
  ]).returning()
  const [personaA, personaB] = await base.db.insert(people).values([
    { fullName: 'Persona sintética A', stakeId: a.id, wardId: barrioA.id },
    { fullName: 'Persona sintética B', stakeId: b.id, wardId: barrioB.id }
  ]).returning()
  await base.db.insert(participantProfiles).values([
    { personId: personaA.id }, { personId: personaB.id, isMember: false }
  ])
  const [actividadA, actividadB] = await base.db.insert(activities).values([
    { code: 'ACT-2026-001', title: 'Actividad sintética A', stakeId: a.id },
    { code: 'ACT-2026-002', title: 'Actividad sintética B', stakeId: b.id }
  ]).returning()
  return { a, b, barrioA, barrioB, usuarioA, usuarioB, personaA, personaB, actividadA, actividadB,
    alcanceA: scopeOf(usuarioA), alcanceB: scopeOf(usuarioB) }
}

it('deriva gastado de egresos reales y devuelve 0.00 sin gastos', async () => {
  const t = await territorio()
  expect((await actividades.buscar(t.actividadA.id, total))?.gastado).toBe('0.00')
  await base.db.insert(financialTransactions).values({ type: 'Egreso', amount: '83.40',
    occurredOn: fecha, description: 'Gasto sintético', activityId: t.actividadB.id,
    stakeId: t.b.id, paymentMethod: 'Efectivo' })
  expect((await actividades.buscar(t.actividadB.id, total))?.gastado).toBe('83.40')
  expect((await actividades.listar({ page: 1, limit: 10 }, total)).items
    .find((item) => item.id === t.actividadB.id)?.gastado).toBe('83.40')
})

it('resume ingresos, egresos, balance y costo solo de actividades con asistentes presentes o tarde', async () => {
  const t = await territorio()
  const [extra] = await base.db.insert(people).values({ fullName: 'Persona sintética C',
    stakeId: t.a.id, wardId: t.barrioA.id }).returning()
  await base.db.insert(attendance).values([
    { activityId: t.actividadA.id, personId: t.personaA.id, sessionDate: fecha,
      wardId: t.barrioA.id, status: 'Presente' },
    { activityId: t.actividadA.id, personId: extra.id, sessionDate: fecha,
      wardId: t.barrioA.id, status: 'Tarde' },
    { activityId: t.actividadA.id, personId: t.personaB.id, sessionDate: fecha,
      wardId: t.barrioB.id, status: 'Ausente' }
  ])
  await base.db.insert(financialTransactions).values([
    { type: 'Ingreso', amount: '200.00', occurredOn: fecha, description: 'Ingreso sintético',
      stakeId: t.a.id, paymentMethod: 'Efectivo' },
    { type: 'Egreso', amount: '60.00', occurredOn: fecha, description: 'Actividad sintética',
      activityId: t.actividadA.id, stakeId: t.a.id, paymentMethod: 'Efectivo' },
    { type: 'Egreso', amount: '20.00', occurredOn: fecha, description: 'Gasto general sintético',
      stakeId: t.a.id, paymentMethod: 'Efectivo' }
  ])
  expect(await finanzas.resumen({}, total)).toEqual({ ingresos: '200.00', egresos: '80.00',
    balance: '120.00', asistentes: 2, costoPorAsistente: '30.00' })
})

it('reemplaza la sesión de forma idempotente y calcula el porcentaje por barrio', async () => {
  const t = await territorio()
  const registros = [
    { personaId: t.personaA.id, estado: 'Presente' as const, confirmado: true, notas: null },
    { personaId: t.personaB.id, estado: 'Ausente' as const, confirmado: true, notas: null }
  ]
  expect(await asistencia.reemplazar(t.actividadA.id, fecha, registros, t.usuarioA.id, total)).toBe(true)
  expect(await asistencia.reemplazar(t.actividadA.id, fecha, registros, t.usuarioA.id, total)).toBe(true)
  expect(await asistencia.sesion(t.actividadA.id, fecha, total)).toHaveLength(2)
  const reporte = await asistencia.generarReporte(t.actividadA.id, fecha, null, t.usuarioA.id, total)
  expect(reporte).toMatchObject({ esperados: 2, presentes: 1, confirmados: 2, porcentaje: '50.00' })
  expect(reporte?.porBarrio).toEqual(expect.arrayContaining([
    { barrioId: t.barrioA.id, esperados: 1, presentes: 1, porcentaje: '100.00' },
    { barrioId: t.barrioB.id, esperados: 1, presentes: 0, porcentaje: '0.00' }
  ]))
  expect(reporte?.porBarrio).toHaveLength(2)
})

it('rechaza a quien no es participante y lista confirmados y asistencia real con las columnas de los PDF', async () => {
  const t = await territorio()
  const [voluntaria] = await base.db.insert(people).values({ fullName: 'Persona sintética V',
    stakeId: t.a.id, wardId: t.barrioA.id }).returning()
  await expect(asistencia.reemplazar(t.actividadA.id, fecha, [
    { personaId: voluntaria.id, estado: 'Presente', confirmado: false, notas: null }], t.usuarioA.id, total))
    .rejects.toBeInstanceOf(PersonaNoParticipante)
  expect(await asistencia.sesion(t.actividadA.id, fecha, total)).toHaveLength(0)

  await asistencia.reemplazar(t.actividadA.id, fecha, [
    { personaId: t.personaA.id, estado: 'Presente', confirmado: true, notas: null },
    { personaId: t.personaB.id, estado: 'Ausente', confirmado: true, notas: null }], t.usuarioA.id, total)
  const confirmados = await asistencia.listado(t.actividadA.id, fecha, 'confirmados', total)
  expect(confirmados).toMatchObject({ tipo: 'confirmados', confirmaron: 2, asistenciaReal: 1, enEsteReporte: 2 })
  const real = await asistencia.listado(t.actividadA.id, fecha, 'asistencia', total)
  expect(real).toMatchObject({ confirmaron: 2, asistenciaReal: 1, enEsteReporte: 1 })
  expect(real.filas).toEqual([{ nombre: 'Persona sintética A', celular: null, fechaNacimiento: null, miembro: true,
    edad: null, estaca: 'Estaca sintética A', barrio: 'Barrio sintético A' }])
  expect(confirmados.filas.find((f) => f.nombre === 'Persona sintética B')).toMatchObject({ miembro: false })
  // Una Estaca no ve en el listado a personas de otra.
  const soloA = await asistencia.listado(t.actividadA.id, fecha, 'confirmados', t.alcanceA)
  expect(soloA.filas.map((f) => f.nombre)).toEqual(['Persona sintética A'])
})

it('impide leer y escribir personas y actividades de otra Estaca con dos usuarios', async () => {
  const t = await territorio()
  expect((await personas.listar({ page: 1, limit: 10 }, t.alcanceA)).items.map((p) => p.id))
    .toEqual([t.personaA.id])
  expect(await personas.buscar(t.personaB.id, t.alcanceA)).toBeNull()
  expect(await personas.editar(t.personaB.id, { nombreCompleto: 'Cambio sintético' }, t.alcanceA)).toBeNull()
  expect((await personas.buscar(t.personaB.id, t.alcanceB))?.nombreCompleto).toBe('Persona sintética B')
  expect((await actividades.listar({ page: 1, limit: 10 }, t.alcanceA)).items.map((a) => a.id))
    .toEqual([t.actividadA.id])
  expect(await actividades.buscar(t.actividadB.id, t.alcanceA)).toBeNull()
  expect(await actividades.editar(t.actividadB.id, { titulo: 'Cambio sintético' }, t.alcanceA)).toBeNull()
  expect((await actividades.buscar(t.actividadB.id, t.alcanceB))?.titulo).toBe('Actividad sintética B')
})
