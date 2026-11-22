import 'reflect-metadata'
import {
  agreements, catalogItems, leaderAssignments, leadershipPositions, meetings, people, stakes, tasks, users
} from '../../src/database/schema'
import { eq } from 'drizzle-orm'
import type { StakeScope } from '../../src/modules/auth/domain/auth.domain'
import { ReunionDrizzleRepository } from '../../src/modules/reuniones/infrastructure/reunion.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new ReunionDrizzleRepository(base.db)
const todo: StakeScope = { kind: 'all' }
const ids = (items: { id: string }[]) => items.map((x) => x.id)

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [a, b] = await base.db.insert(stakes).values([
    { code: 'TEST-RA', name: 'Estaca sintética A' }, { code: 'TEST-RB', name: 'Estaca sintética B' }
  ]).returning()
  const [consejo, devocional] = await base.db.insert(catalogItems).values([
    { kind: 'meeting_type', label: 'Consejo sintético' }, { kind: 'meeting_type', label: 'Devocional sintético' }
  ]).returning()
  const [usuario] = await base.db.insert(users).values({
    email: 'reuniones@example.test', displayName: 'Usuario sintético', passwordHash: 'hash', role: 'admin'
  }).returning()
  const [personaA1, personaA2, personaB, inactiva] = await base.db.insert(people).values([
    { fullName: 'Persona A1', stakeId: a.id },
    { fullName: 'Persona A2', stakeId: a.id },
    { fullName: 'Persona B', stakeId: b.id },
    { fullName: 'Persona inactiva', stakeId: a.id, isActive: false }
  ]).returning()
  const [cargoCentro] = await base.db.insert(leadershipPositions).values(
    { name: `Vicepresidente sintético ${crypto.randomUUID()}`, scope: 'centro' }).returning()
  await base.db.insert(leaderAssignments).values([personaA1, personaA2, personaB].map((p) =>
    ({ personId: p.id, positionId: cargoCentro.id })))
  const [primera, segunda, centro, ajena] = await base.db.insert(meetings).values([
    { title: 'Consejo de planificación', startsAt: new Date('2026-10-05T15:00:00Z'), stakeId: a.id, typeId: consejo.id },
    { title: 'Devocional de octubre', startsAt: new Date('2026-10-12T15:00:00Z'), stakeId: a.id, typeId: devocional.id },
    { title: 'Reunión del Centro', startsAt: new Date('2026-10-20T15:00:00Z'), stakeId: null },
    { title: 'Reunión de otra Estaca', startsAt: new Date('2026-10-08T15:00:00Z'), stakeId: b.id }
  ]).returning()
  return { a, b, consejo, devocional, usuario, personaA1, personaA2, personaB, inactiva, primera, segunda, centro, ajena,
    alcanceA: { kind: 'stake', stakeId: a.id } as StakeScope }
}

describe('ReunionDrizzleRepository (PostgreSQL)', () => {
  it('una Estaca ve sus reuniones y las del Centro, ordenadas por fecha, y no las de otra', async () => {
    const t = await datos()
    const { items, total } = await repo.listar({ page: 1, limit: 20 }, t.alcanceA)
    expect(total).toBe(3)
    expect(ids(items)).toEqual([t.primera.id, t.segunda.id, t.centro.id])
    expect(await repo.buscar(t.ajena.id, t.alcanceA)).toBeNull()
    expect((await repo.listar({ page: 1, limit: 20 }, { kind: 'none' })).total).toBe(0)
    expect((await repo.listar({ page: 1, limit: 20 }, todo)).total).toBe(4)
  })

  it('combina rango de fechas, tipo y texto sin distinguir acentos, y pagina sobre lo filtrado', async () => {
    const t = await datos()
    const rango = { desde: new Date('2026-10-01T00:00:00Z'), hasta: new Date('2026-10-15T00:00:00Z') }
    const pagina1 = await repo.listar({ ...rango, page: 1, limit: 1 }, t.alcanceA)
    expect(pagina1.total).toBe(2)
    expect(ids(pagina1.items)).toEqual([t.primera.id])
    expect(ids((await repo.listar({ ...rango, page: 2, limit: 1 }, t.alcanceA)).items)).toEqual([t.segunda.id])
    expect(ids((await repo.listar({ page: 1, limit: 20, tipoId: t.devocional.id }, t.alcanceA)).items)).toEqual([t.segunda.id])
    expect(ids((await repo.listar({ page: 1, limit: 20, q: 'PLANIFICACION' }, t.alcanceA)).items)).toEqual([t.primera.id])
    expect((await repo.listar({ page: 1, limit: 20, q: '%' }, t.alcanceA)).total).toBe(0)
    expect(ids((await repo.listar({ page: 1, limit: 20, estacaId: t.b.id }, todo)).items)).toEqual([t.ajena.id])
  })

  it('no edita ni borra lo de otra Estaca ni lo del Centro', async () => {
    const t = await datos()
    expect(await repo.editar(t.ajena.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.editar(t.centro.id, { titulo: 'Intento' }, t.alcanceA)).toBeNull()
    expect(await repo.eliminar(t.ajena.id, t.alcanceA)).toBe(false)
    expect(await repo.eliminar(t.centro.id, t.alcanceA)).toBe(false)
    expect((await repo.editar(t.primera.id, { titulo: 'Consejo corregido' }, t.alcanceA))?.titulo).toBe('Consejo corregido')
    expect(await repo.eliminar(t.centro.id, todo)).toBe(true)
  })

  it('reemplaza los asistentes dentro del alcance y los lee por lote sin mezclar reuniones', async () => {
    const t = await datos()
    expect(await repo.reemplazarAsistentes(t.primera.id, [t.personaA1.id, t.personaA2.id], t.alcanceA)).toBe(true)
    expect(await repo.reemplazarAsistentes(t.segunda.id, [t.personaA2.id], t.alcanceA)).toBe(true)
    expect(await repo.reemplazarAsistentes(t.ajena.id, [t.personaB.id], t.alcanceA)).toBe(false)
    expect(await repo.asistentes(t.ajena.id)).toEqual([])
    const lote = await repo.asistentesDe([t.primera.id, t.segunda.id, t.centro.id])
    expect([...(lote.get(t.primera.id) ?? [])].sort()).toEqual([t.personaA1.id, t.personaA2.id].sort())
    expect(lote.get(t.segunda.id)).toEqual([t.personaA2.id])
    expect(lote.get(t.centro.id)).toEqual([])
    expect(await repo.reemplazarAsistentes(t.primera.id, [], t.alcanceA)).toBe(true)
    expect(await repo.asistentes(t.primera.id)).toEqual([])
    expect((await repo.asistentesDe([])).size).toBe(0)
  })

  it('crea y edita acuerdos solo en reuniones propias y los lista por lote', async () => {
    const t = await datos()
    const creado = await repo.crearAcuerdo(t.primera.id, { texto: 'Reservar el salón', responsableId: t.personaA1.id, plazo: '2026-10-30' }, t.alcanceA)
    expect(creado).toMatchObject({ texto: 'Reservar el salón', estado: 'Pendiente', plazo: '2026-10-30', tareaId: null })
    expect(await repo.crearAcuerdo(t.ajena.id, { texto: 'Intento', responsableId: t.personaB.id }, t.alcanceA)).toBeNull()
    expect(await repo.crearAcuerdo(t.centro.id, { texto: 'Intento', responsableId: t.personaA1.id }, t.alcanceA)).toBeNull()
    const editado = await repo.editarAcuerdo(t.primera.id, creado!.id, { estado: 'Cumplido' }, t.alcanceA)
    expect(editado).toMatchObject({ estado: 'Cumplido', texto: 'Reservar el salón' })
    expect(await repo.editarAcuerdo(t.segunda.id, creado!.id, { estado: 'Cancelado' }, t.alcanceA)).toBeNull()
    expect((await repo.buscarAcuerdo(t.primera.id, creado!.id, t.alcanceA))?.estado).toBe('Cumplido')
    expect(await repo.buscarAcuerdo(t.segunda.id, creado!.id, t.alcanceA)).toBeNull()
    const porLote = await repo.acuerdosDe([t.primera.id, t.segunda.id])
    expect(porLote.get(t.primera.id)?.map((x) => x.id)).toEqual([creado!.id])
    expect(porLote.get(t.segunda.id)).toEqual([])
  })

  it('reportar y verificar un acuerdo es atómico: cada paso ocurre una sola vez y guarda quién y cuándo', async () => {
    const t = await datos()
    const acuerdo = (await repo.crearAcuerdo(t.primera.id,
      { texto: 'Llamar a la persona encargada', responsableId: t.personaA1.id, plazo: '2026-10-25' }, t.alcanceA))!
    const ahora = new Date('2026-10-20T15:00:00Z')

    // No se puede verificar ni rechazar algo que nadie reportó.
    expect(await repo.verificarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, ahora)).toBeNull()
    expect(await repo.rechazarReporte(t.primera.id, acuerdo.id)).toBeNull()

    // Dos reportes a la vez: solo uno gana.
    const reportes = await Promise.all([
      repo.reportarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, 'Ya hablé con ella', ahora),
      repo.reportarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, 'Otro reporte', ahora)
    ])
    expect(reportes.filter((r) => r !== null)).toHaveLength(1)
    const [fila] = await base.db.select().from(agreements).where(eq(agreements.id, acuerdo.id))
    expect(fila).toMatchObject({ status: 'Reportado', reportedBy: t.usuario.id, verifiedAt: null })
    expect(fila.reportedAt?.toISOString()).toBe(ahora.toISOString())

    // Dos verificaciones a la vez: solo una gana y queda quién y cuándo.
    const verificaciones = await Promise.all([
      repo.verificarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, ahora),
      repo.verificarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, ahora)
    ])
    expect(verificaciones.filter((r) => r !== null)).toHaveLength(1)
    const [verificado] = await base.db.select().from(agreements).where(eq(agreements.id, acuerdo.id))
    expect(verificado).toMatchObject({ status: 'Cumplido', verifiedBy: t.usuario.id })
    expect(verificado.verifiedAt?.toISOString()).toBe(ahora.toISOString())

    // Un acuerdo ya verificado no se vuelve a reportar ni a rechazar.
    expect(await repo.reportarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, null, ahora)).toBeNull()
    expect(await repo.rechazarReporte(t.primera.id, acuerdo.id)).toBeNull()
  })

  it('rechazar un reporte devuelve el acuerdo a En Progreso y permite reportarlo de nuevo', async () => {
    const t = await datos()
    const acuerdo = (await repo.crearAcuerdo(t.primera.id, { texto: 'Dar seguimiento', responsableId: t.personaA1.id }, t.alcanceA))!
    await repo.reportarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, null, new Date())
    expect((await repo.rechazarReporte(t.primera.id, acuerdo.id))?.estado).toBe('En Progreso')
    const segundo = await repo.reportarAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, 'Ahora sí', new Date())
    expect(segundo).toMatchObject({ estado: 'Reportado', notaReporte: 'Ahora sí', verificadoEn: null })
  })

  it('crear la tarea de un acuerdo dos veces a la vez deja una sola tarea', async () => {
    const t = await datos()
    const acuerdo = (await repo.crearAcuerdo(t.primera.id,
      { texto: 'Enviar invitaciones', responsableId: t.personaA1.id, plazo: '2026-10-25' }, t.alcanceA))!
    const resultados = await Promise.all([
      repo.crearTareaDeAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, t.alcanceA),
      repo.crearTareaDeAcuerdo(t.primera.id, acuerdo.id, t.usuario.id, t.alcanceA)
    ])
    expect(resultados.filter((r) => typeof r === 'object' && r !== null)).toHaveLength(1)
    expect(resultados.filter((r) => r === 'vinculado')).toHaveLength(1)
    const creadas = await base.db.select().from(tasks)
    expect(creadas).toHaveLength(1)
    expect(creadas[0]).toMatchObject({ title: 'Enviar invitaciones', assigneePersonId: t.personaA1.id,
      dueDate: '2026-10-25', stakeId: t.a.id })
    const [vinculado] = await base.db.select().from(agreements)
    expect(vinculado.taskId).toBe(creadas[0].id)
  })

  it('no crea tareas desde acuerdos de reuniones ajenas ni de acuerdos inexistentes', async () => {
    const t = await datos()
    const [ajeno] = await base.db.insert(agreements).values({ meetingId: t.ajena.id, text: 'Ajeno', responsiblePersonId: t.personaB.id }).returning()
    expect(await repo.crearTareaDeAcuerdo(t.ajena.id, ajeno.id, t.usuario.id, t.alcanceA)).toBeNull()
    expect(await repo.crearTareaDeAcuerdo(t.primera.id, crypto.randomUUID(), t.usuario.id, t.alcanceA)).toBeNull()
    expect(await base.db.select().from(tasks)).toHaveLength(0)
  })

  it('valida tipo, Estaca y personas activas del comité de la misma Estaca', async () => {
    const t = await datos()
    expect(await repo.tipoValido(t.consejo.id)).toBe(true)
    const [otroTipo] = await base.db.insert(catalogItems).values({ kind: 'finance_category', label: 'No es de reuniones' }).returning()
    expect(await repo.tipoValido(otroTipo.id)).toBe(false)
    expect(await repo.estacaValida(t.a.id)).toBe(true)
    expect(await repo.estacaValida(crypto.randomUUID())).toBe(false)
    expect(await repo.integrantesValidos([t.personaA1.id, t.personaA2.id], t.a.id)).toBe(true)
    expect(await repo.integrantesValidos([t.personaA1.id, t.personaB.id], t.a.id)).toBe(false)
    expect(await repo.integrantesValidos([t.inactiva.id], t.a.id)).toBe(false)
    expect(await repo.integrantesValidos([], t.a.id)).toBe(true)
  })

  it('solo admite como asistentes, quien preside y responsables a quienes integran la Presidencia', async () => {
    const t = await datos()
    const fuera = await base.db.insert(people).values({ fullName: 'Persona sin cargo', stakeId: t.a.id }).returning()
    expect(await repo.integrantesValidos([fuera[0].id], t.a.id)).toBe(false)
    expect(await repo.integrantesValidos([t.personaA1.id, fuera[0].id], null)).toBe(false)
    const [centro, deEstaca] = await base.db.insert(leadershipPositions).values([
      { name: `Cargo de Centro sintético ${crypto.randomUUID()}`, scope: 'centro' },
      { name: `Cargo de Estaca sintético ${crypto.randomUUID()}`, scope: 'estaca' }
    ]).returning()
    // Un cargo de Estaca no es de la Presidencia.
    await base.db.insert(leaderAssignments).values({ personId: fuera[0].id, positionId: deEstaca.id, stakeId: t.a.id })
    expect(await repo.integrantesValidos([fuera[0].id], t.a.id)).toBe(false)
    // Un cargo de Centro inactivo tampoco.
    const [vieja] = await base.db.insert(leaderAssignments).values(
      { personId: fuera[0].id, positionId: centro.id, isActive: false }).returning()
    expect(await repo.integrantesValidos([fuera[0].id], t.a.id)).toBe(false)
    // Con un cargo activo de Centro sí, en una reunión de su Estaca y en una del Centro.
    await base.db.update(leaderAssignments).set({ isActive: true }).where(eq(leaderAssignments.id, vieja.id))
    expect(await repo.integrantesValidos([fuera[0].id], t.a.id)).toBe(true)
    expect(await repo.integrantesValidos([fuera[0].id], null)).toBe(true)
    // Una persona de otra Estaca no entra en una reunión de la Estaca A aunque integre la Presidencia.
    expect(await repo.integrantesValidos([t.personaB.id], t.a.id)).toBe(false)
    expect(await repo.integrantesValidos([t.personaB.id], null)).toBe(true)
  })
})
