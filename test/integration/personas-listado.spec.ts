import 'reflect-metadata'
import {
  activities, activityAssignments, attendance, catalogItems, participantProfiles, people, stakes, tasks,
  volunteerProfiles, wards
} from '../../src/database/schema'
import { PersonaDrizzleRepository } from '../../src/modules/personas/infrastructure/persona.drizzle.repository'
import { crearBaseDePrueba } from './db'

const base = crearBaseDePrueba()
const repo = new PersonaDrizzleRepository(base.db)
const total = { kind: 'all' } as const

beforeEach(base.limpiar)
afterAll(async () => { await base.limpiar(); await base.cerrar() })

async function datos() {
  const [estaca] = await base.db.insert(stakes).values({ code: 'TEST-P', name: 'Estaca sintética' }).returning()
  const [barrioA, barrioB] = await base.db.insert(wards).values([
    { stakeId: estaca.id, name: 'Barrio sintético A' }, { stakeId: estaca.id, name: 'Barrio sintético B' }
  ]).returning()
  const [ana, beto, sinPerfil] = await base.db.insert(people).values([
    { fullName: 'Ana sintética', stakeId: estaca.id, wardId: barrioA.id },
    { fullName: 'Beto sintético', stakeId: estaca.id, wardId: barrioB.id },
    { fullName: 'Carla sintética', stakeId: estaca.id }
  ]).returning()
  await base.db.insert(participantProfiles).values([
    { personId: ana.id, isMember: false, talents: ['canto'] }, { personId: beto.id }
  ])
  const [area] = await base.db.insert(catalogItems).values({ kind: 'volunteer_area', label: 'Área sintética' }).returning()
  await base.db.insert(volunteerProfiles).values({ personId: ana.id, status: 'Inactivo', areaId: area.id })
  const [actividad] = await base.db.insert(activities).values({
    code: 'ACT-2026-900', title: 'Actividad sintética', stakeId: estaca.id, status: 'En Curso',
    budgetEstimated: '10.00', targetBeneficiaries: 5, startDate: '2026-10-01'
  }).returning()
  await base.db.insert(attendance).values([
    { activityId: actividad.id, personId: ana.id, sessionDate: '2026-10-01', status: 'Presente' },
    { activityId: actividad.id, personId: ana.id, sessionDate: '2026-10-02', status: 'Tarde' },
    { activityId: actividad.id, personId: ana.id, sessionDate: '2026-10-03', status: 'Ausente' }
  ])
  return { ana, beto, sinPerfil, barrioA, barrioB, area }
}

describe('PersonaDrizzleRepository (PostgreSQL)', () => {
  it('filtra por miembro, estado de voluntario y barrio', async () => {
    const { ana, beto, barrioB } = await datos()
    const base_ = { page: 1, limit: 20 }
    const noMiembros = await repo.listar({ ...base_, perfil: 'participante', miembro: false }, total)
    expect(noMiembros.items.map((p) => p.id)).toEqual([ana.id])
    const miembros = await repo.listar({ ...base_, perfil: 'participante', miembro: true }, total)
    expect(miembros.items.map((p) => p.id)).toEqual([beto.id])
    const inactivos = await repo.listar({ ...base_, perfil: 'voluntario', estado: 'Inactivo' }, total)
    expect(inactivos.items.map((p) => p.id)).toEqual([ana.id])
    const sinVoluntarios = await repo.listar({ ...base_, perfil: 'voluntario', estado: 'Activo' }, total)
    expect(sinVoluntarios.total).toBe(0)
    const delBarrio = await repo.listar({ ...base_, perfil: 'participante', barrioId: barrioB.id }, total)
    expect(delBarrio.items.map((p) => p.id)).toEqual([beto.id])
  })

  it('filtra voluntarios por área', async () => {
    const { ana, area } = await datos()
    const base_ = { page: 1, limit: 20, perfil: 'voluntario' as const }
    expect((await repo.listar({ ...base_, areaId: area.id }, total)).items.map((p) => p.id)).toEqual([ana.id])
    expect((await repo.listar({ ...base_, areaId: crypto.randomUUID() }, total)).total).toBe(0)
  })

  it('resume perfiles y cuenta solo asistencias presentes o tarde', async () => {
    const { ana, beto, sinPerfil } = await datos()
    const resumen = await repo.resumenPerfiles([ana.id, beto.id, sinPerfil.id])
    expect(resumen.get(ana.id)).toMatchObject({
      asistencias: 2, participante: { esMiembro: false, talentos: ['canto'] }, voluntario: { estado: 'Inactivo' }
    })
    expect(resumen.get(beto.id)).toMatchObject({ asistencias: 0, voluntario: null, participante: { esMiembro: true } })
    expect(resumen.get(sinPerfil.id)).toEqual({ participante: null, voluntario: null, asistencias: 0 })
    expect((await repo.resumenPerfiles([])).size).toBe(0)
  })

  it('un voluntario pasa a Inactivo a los 60 días sin actividad y vuelve a Activo con cualquier actividad reciente', async () => {
    const dia = (atras: number) => new Date(Date.now() - atras * 86_400_000).toISOString().slice(0, 10)
    const [estaca] = await base.db.insert(stakes).values({ code: 'TEST-V', name: 'Estaca sintética' }).returning()
    const [sinActividad, conActividad, conTarea, reactivado, conActividadFutura, manual] =
      await base.db.insert(people).values(['Sin actividad', 'Con actividad', 'Con tarea', 'Reactivado',
        'Actividad futura', 'Marcado a mano'].map((fullName) => ({ fullName, stakeId: estaca.id }))).returning()
    const [pasada, futura] = await base.db.insert(activities).values([
      { code: 'ACT-2026-V1', title: 'Pasada', stakeId: estaca.id, budgetEstimated: '1.00', startDate: dia(10) },
      { code: 'ACT-2026-V2', title: 'Futura', stakeId: estaca.id, budgetEstimated: '1.00', startDate: dia(-10) }
    ]).returning()
    await base.db.insert(volunteerProfiles).values([
      { personId: sinActividad.id, joinedOn: dia(90) }, { personId: conActividad.id, joinedOn: dia(90) },
      { personId: conTarea.id, joinedOn: dia(90) }, { personId: reactivado.id, joinedOn: dia(90), reactivatedOn: dia(5) },
      { personId: conActividadFutura.id, joinedOn: dia(90) },
      { personId: manual.id, joinedOn: dia(1), status: 'Inactivo' }
    ])
    await base.db.insert(activityAssignments).values([
      { activityId: pasada.id, personId: conActividad.id }, { activityId: futura.id, personId: conActividadFutura.id }
    ])
    await base.db.insert(tasks).values([
      { title: 'Hecha', assigneePersonId: conTarea.id, status: 'Completada', stakeId: estaca.id },
      { title: 'Pendiente', assigneePersonId: sinActividad.id, status: 'Pendiente', stakeId: estaca.id }
    ])
    const estado = async (id: string) => (await repo.voluntario(id))!.estado
    expect(await estado(sinActividad.id)).toBe('Inactivo')
    expect(await estado(conActividad.id)).toBe('Activo')
    expect(await estado(conTarea.id)).toBe('Activo')
    expect(await estado(reactivado.id)).toBe('Activo')
    expect(await estado(conActividadFutura.id)).toBe('Inactivo')
    expect(await estado(manual.id)).toBe('Inactivo')
    expect((await repo.voluntario(conActividad.id))!.ultimaActividadEn).toBe(dia(10))
    const base_ = { page: 1, limit: 20, perfil: 'voluntario' as const }
    const activos = await repo.listar({ ...base_, estado: 'Activo' }, total)
    expect(activos.items.map((p) => p.id).sort()).toEqual([conActividad.id, conTarea.id, reactivado.id].sort())
    expect((await repo.listar({ ...base_, estado: 'Inactivo' }, total)).total).toBe(3)
    // Reactivar a mano reinicia el plazo: pasa a Activo aunque no tenga actividad.
    await repo.guardarVoluntario(sinActividad.id, { areaId: null, estado: 'Activo', habilidades: null,
      diasDisponibles: ['lunes'], ingresoEn: dia(90) }, dia(0))
    expect(await estado(sinActividad.id)).toBe('Activo')
    expect((await repo.voluntario(sinActividad.id))!.diasDisponibles).toEqual(['lunes'])
  })

  it('busca por nombre sin distinguir mayúsculas ni acentos y trata % y _ como texto', async () => {
    const [estaca] = await base.db.insert(stakes).values({ code: 'TEST-Q', name: 'Estaca sintética' }).returning()
    await base.db.insert(people).values([
      { fullName: 'Lucía Zúñiga Cáceres', stakeId: estaca.id },
      { fullName: 'ÁNGEL PEÑA', stakeId: estaca.id },
      { fullName: 'Pedro Ramos', stakeId: estaca.id }
    ])
    const buscar = async (qNombre: string) =>
      (await repo.listar({ page: 1, limit: 20, qNombre }, total)).items.map((p) => p.nombreCompleto)

    expect(await buscar('lucia')).toEqual(['Lucía Zúñiga Cáceres'])
    expect(await buscar('Lucía')).toEqual(['Lucía Zúñiga Cáceres'])
    expect(await buscar('ZUNIGA')).toEqual(['Lucía Zúñiga Cáceres'])
    expect(await buscar('zúñiga caceres')).toEqual(['Lucía Zúñiga Cáceres'])
    expect(await buscar('angel')).toEqual(['ÁNGEL PEÑA'])
    expect(await buscar('pena')).toEqual(['ÁNGEL PEÑA'])
    expect(await buscar('ramos')).toEqual(['Pedro Ramos'])
    // Un comodín escrito por el usuario no coincide con todo.
    expect(await buscar('%')).toEqual([])
    expect(await buscar('_')).toEqual([])
  })

  it('ordena los nombres en español: la Ñ y las tildes no van al final', async () => {
    const [estaca] = await base.db.insert(stakes).values({ code: 'TEST-O', name: 'Estaca sintética' }).returning()
    await base.db.insert(people).values(['Zúñiga Cáceres', 'Ñavincopa Ríos', 'Álvarez Soto', 'Alvarado Paz', 'Benítez Cruz']
      .map((fullName) => ({ fullName, stakeId: estaca.id })))
    const orden = (await repo.listar({ page: 1, limit: 20 }, total)).items.map((p) => p.nombreCompleto)
    expect(orden).toEqual(['Alvarado Paz', 'Álvarez Soto', 'Benítez Cruz', 'Ñavincopa Ríos', 'Zúñiga Cáceres'])
  })
})
