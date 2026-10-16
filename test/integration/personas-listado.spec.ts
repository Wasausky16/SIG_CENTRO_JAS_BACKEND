import 'reflect-metadata'
import {
  activities, attendance, catalogItems, participantProfiles, people, stakes, volunteerProfiles, wards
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
    { fullName: 'Ana sintética', documentNumberEncrypted: 'c1', documentNumberHash: 'i1', stakeId: estaca.id, wardId: barrioA.id },
    { fullName: 'Beto sintético', documentNumberEncrypted: 'c2', documentNumberHash: 'i2', stakeId: estaca.id, wardId: barrioB.id },
    { fullName: 'Carla sintética', documentNumberEncrypted: 'c3', documentNumberHash: 'i3', stakeId: estaca.id }
  ]).returning()
  await base.db.insert(participantProfiles).values([
    { personId: ana.id, status: 'Investigador', talents: ['canto'] }, { personId: beto.id, status: 'Graduado' }
  ])
  const [area] = await base.db.insert(catalogItems).values({ kind: 'volunteer_area', label: 'Área sintética' }).returning()
  await base.db.insert(volunteerProfiles).values({ personId: ana.id, status: 'En Pausa', areaId: area.id })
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
  it('filtra por estado del perfil y por barrio', async () => {
    const { ana, beto, barrioB } = await datos()
    const base_ = { page: 1, limit: 20 }
    const investigadores = await repo.listar({ ...base_, perfil: 'participante', estado: 'Investigador' }, total)
    expect(investigadores.items.map((p) => p.id)).toEqual([ana.id])
    const graduados = await repo.listar({ ...base_, perfil: 'participante', estado: 'Graduado' }, total)
    expect(graduados.items.map((p) => p.id)).toEqual([beto.id])
    const enPausa = await repo.listar({ ...base_, perfil: 'voluntario', estado: 'En Pausa' }, total)
    expect(enPausa.items.map((p) => p.id)).toEqual([ana.id])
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
      asistencias: 2, participante: { estado: 'Investigador', talentos: ['canto'] }, voluntario: { estado: 'En Pausa' }
    })
    expect(resumen.get(beto.id)).toMatchObject({ asistencias: 0, voluntario: null, participante: { estado: 'Graduado' } })
    expect(resumen.get(sinPerfil.id)).toEqual({ participante: null, voluntario: null, asistencias: 0 })
    expect((await repo.resumenPerfiles([])).size).toBe(0)
  })

  it('busca por nombre sin distinguir mayúsculas ni acentos y trata % y _ como texto', async () => {
    const [estaca] = await base.db.insert(stakes).values({ code: 'TEST-Q', name: 'Estaca sintética' }).returning()
    await base.db.insert(people).values([
      { fullName: 'Lucía Zúñiga Cáceres', documentNumberEncrypted: 'c1', documentNumberHash: 'q1', stakeId: estaca.id },
      { fullName: 'ÁNGEL PEÑA', documentNumberEncrypted: 'c2', documentNumberHash: 'q2', stakeId: estaca.id },
      { fullName: 'Pedro Ramos', documentNumberEncrypted: 'c3', documentNumberHash: 'q3', stakeId: estaca.id }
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
      .map((fullName, i) => ({ fullName, documentNumberEncrypted: `c${i}`, documentNumberHash: `o${i}`, stakeId: estaca.id })))
    const orden = (await repo.listar({ page: 1, limit: 20 }, total)).items.map((p) => p.nombreCompleto)
    expect(orden).toEqual(['Alvarado Paz', 'Álvarez Soto', 'Benítez Cruz', 'Ñavincopa Ríos', 'Zúñiga Cáceres'])
  })
})
