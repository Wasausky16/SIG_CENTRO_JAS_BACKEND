import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, exists, inArray, or, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import {
  attendance, catalogItems, leaderAssignments, leadershipPositions, participantProfiles,
  people, stakes, users, volunteerProfiles, wards
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import { estadoVoluntarioSql, ultimaActividadSql } from '../../../database/volunteer-activity'
import { contieneTexto, ordenAlfabetico } from '../../../database/text-search'
import type { StakeScope } from '../../auth/domain/auth.domain'
import type { Cargo, DiaSemana, PerfilParticipante, PerfilVoluntario, Persona, VoluntarioConActividad } from '../domain/persona'
import {
  type CambiosPersona, type DatosDuplicado, type FiltroPersonas, type NuevaPersona, PersonaRepository,
  type ResumenPerfiles
} from '../application/ports/persona.repository'

type Fila = typeof people.$inferSelect
const aPersona = (f: Fila): Persona => ({
  id: f.id, nombreCompleto: f.fullName, tipoDocumento: f.documentType, dniCifrado: f.documentNumberEncrypted,
  dniIndice: f.documentNumberHash, telefono: f.phone, correo: f.email,
  fechaNacimiento: f.birthDate, fotoClave: f.photoKey,
  contactoEmergenciaNombre: f.emergencyContactName, contactoEmergenciaTelefono: f.emergencyContactPhone,
  estacaId: f.stakeId, barrioId: f.wardId, notas: f.notes, activo: f.isActive,
  creadoEn: f.createdAt, actualizadoEn: f.updatedAt
})
// Fila de volunteer_profiles con el estado real y la última actividad calculados en SQL.
const columnasVoluntario = {
  personId: volunteerProfiles.personId, areaId: volunteerProfiles.areaId, estado: estadoVoluntarioSql,
  habilidades: volunteerProfiles.skills, dias: volunteerProfiles.availableDays,
  ingresoEn: volunteerProfiles.joinedOn, ultimaActividadEn: ultimaActividadSql
}
const aVoluntario = (f: { areaId: string | null; estado: 'Activo' | 'Inactivo'; habilidades: string[] | null;
  dias: string[] | null; ingresoEn: string | null; ultimaActividadEn: string | null }): VoluntarioConActividad => ({
  areaId: f.areaId, estado: f.estado, habilidades: f.habilidades, diasDisponibles: f.dias as DiaSemana[] | null,
  ingresoEn: f.ingresoEn, ultimaActividadEn: f.ultimaActividadEn
})
const aCargo = (f: typeof leaderAssignments.$inferSelect): Cargo => ({
  id: f.id, positionId: f.positionId, estacaId: f.stakeId, barrioId: f.wardId,
  iniciaEn: f.startsOn, terminaEn: f.endsOn, activo: f.isActive
})

@Injectable()
export class PersonaDrizzleRepository extends PersonaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(f: FiltroPersonas, scope: StakeScope) {
    const estadoVoluntario = f.estado ? sql`${estadoVoluntarioSql} = ${f.estado}` : undefined
    const perfil = f.perfil === 'participante' ? exists(this.db.select({ id: participantProfiles.personId })
      .from(participantProfiles).where(and(eq(participantProfiles.personId, people.id),
        f.miembro !== undefined ? eq(participantProfiles.isMember, f.miembro) : undefined))) :
      f.perfil === 'voluntario' ? exists(this.db.select({ id: volunteerProfiles.personId })
        .from(volunteerProfiles).where(and(eq(volunteerProfiles.personId, people.id), estadoVoluntario,
          f.areaId ? eq(volunteerProfiles.areaId, f.areaId) : undefined))) :
        f.perfil === 'lider' ? exists(this.db.select({ id: leaderAssignments.id })
          .from(leaderAssignments).where(eq(leaderAssignments.personId, people.id))) : undefined
    const where = and(stakeFilter(people.stakeId, scope),
      f.qNombre ? contieneTexto(people.fullName, f.qNombre) : undefined,
      f.qIndices?.length ? inArray(people.documentNumberHash, f.qIndices) : undefined,
      f.estacaId ? eq(people.stakeId, f.estacaId) : undefined,
      f.barrioId ? eq(people.wardId, f.barrioId) : undefined,
      f.activo !== undefined ? eq(people.isActive, f.activo) : undefined,
      f.personId ? eq(people.id, f.personId) : undefined, perfil)
    const [filas, [conteo]] = await Promise.all([
      this.db.select().from(people).where(where).orderBy(ordenAlfabetico(people.fullName), asc(people.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(people).where(where)
    ])
    return { items: filas.map(aPersona), total: conteo.total }
  }

  // Perfiles y asistencias de varias personas en 3 consultas (no una por persona).
  async resumenPerfiles(ids: string[]) {
    const resumen = new Map<string, ResumenPerfiles>(ids.map((id) => [id, { participante: null, voluntario: null, asistencias: 0 }]))
    if (!ids.length) return resumen
    const [participantes, voluntarios, asistencias] = await Promise.all([
      this.db.select().from(participantProfiles).where(inArray(participantProfiles.personId, ids)),
      this.db.select(columnasVoluntario).from(volunteerProfiles).where(inArray(volunteerProfiles.personId, ids)),
      this.db.select({ personId: attendance.personId, total: count() }).from(attendance)
        .where(and(inArray(attendance.personId, ids), inArray(attendance.status, ['Presente', 'Tarde'])))
        .groupBy(attendance.personId)
    ])
    for (const f of participantes) {
      const r = resumen.get(f.personId)
      if (r) r.participante = { esMiembro: f.isMember, talentos: f.talents }
    }
    for (const f of voluntarios) {
      const r = resumen.get(f.personId)
      if (r) r.voluntario = aVoluntario(f)
    }
    for (const f of asistencias) {
      const r = resumen.get(f.personId)
      if (r) r.asistencias = f.total
    }
    return resumen
  }

  async buscar(id: string, scope: StakeScope) {
    const [fila] = await this.db.select().from(people)
      .where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return fila ? aPersona(fila) : null
  }
  async buscarPosiblesDuplicados(d: DatosDuplicado, scope: StakeScope) {
    const mismoNombreYNacimiento = d.fechaNacimiento ? and(
      sql`lower(trim(${people.fullName})) = ${d.nombreCompleto.trim().toLowerCase()}`,
      eq(people.birthDate, d.fechaNacimiento)) : undefined
    const mismoCelular = d.telefono ? eq(people.phone, d.telefono) : undefined
    const coincidencia = or(mismoNombreYNacimiento, mismoCelular)
    if (!coincidencia) return []
    return this.db.select({ id: people.id, nombreCompleto: people.fullName }).from(people)
      .where(and(stakeFilter(people.stakeId, scope), coincidencia)).orderBy(asc(people.id)).limit(5)
  }
  async personaDeUsuario(usuarioId: string) {
    const [fila] = await this.db.select({ id: users.personId }).from(users)
      .where(eq(users.id, usuarioId)).limit(1)
    return fila?.id ?? null
  }
  async estacaActiva(id: string) {
    const [fila] = await this.db.select({ id: stakes.id }).from(stakes)
      .where(and(eq(stakes.id, id), eq(stakes.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async barrioValido(id: string, estacaId: string) {
    const [fila] = await this.db.select({ id: wards.id }).from(wards)
      .where(and(eq(wards.id, id), eq(wards.stakeId, estacaId), eq(wards.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async areaValida(id: string) {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems)
      .where(and(eq(catalogItems.id, id), eq(catalogItems.kind, 'volunteer_area'), eq(catalogItems.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async cargoValido(id: string) {
    const [fila] = await this.db.select({ id: leadershipPositions.id }).from(leadershipPositions)
      .where(and(eq(leadershipPositions.id, id), eq(leadershipPositions.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async crear(datos: NuevaPersona) {
    const [fila] = await this.db.insert(people).values({
      fullName: datos.nombreCompleto, phone: datos.telefono, email: datos.correo,
      birthDate: datos.fechaNacimiento, photoKey: datos.fotoClave,
      emergencyContactName: datos.contactoEmergenciaNombre, emergencyContactPhone: datos.contactoEmergenciaTelefono,
      stakeId: datos.estacaId, wardId: datos.barrioId, notes: datos.notas, createdBy: datos.creadoPor
    }).returning()
    return aPersona(fila)
  }
  async editar(id: string, c: CambiosPersona, scope: StakeScope) {
    const [fila] = await this.db.update(people).set({
      ...(c.nombreCompleto !== undefined && { fullName: c.nombreCompleto }),
      ...(c.telefono !== undefined && { phone: c.telefono }),
      ...(c.correo !== undefined && { email: c.correo }),
      ...(c.fechaNacimiento !== undefined && { birthDate: c.fechaNacimiento }),
      ...(c.fotoClave !== undefined && { photoKey: c.fotoClave }),
      ...(c.contactoEmergenciaNombre !== undefined && { emergencyContactName: c.contactoEmergenciaNombre }),
      ...(c.contactoEmergenciaTelefono !== undefined && { emergencyContactPhone: c.contactoEmergenciaTelefono }),
      ...(c.estacaId !== undefined && { stakeId: c.estacaId }),
      ...(c.barrioId !== undefined && { wardId: c.barrioId }),
      ...(c.notas !== undefined && { notes: c.notas }),
      ...(c.activo !== undefined && { isActive: c.activo }), updatedAt: new Date()
    }).where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).returning()
    return fila ? aPersona(fila) : null
  }
  async participante(id: string): Promise<PerfilParticipante | null> {
    const [f] = await this.db.select().from(participantProfiles).where(eq(participantProfiles.personId, id)).limit(1)
    return f ? { esMiembro: f.isMember, talentos: f.talents } : null
  }
  async guardarParticipante(id: string, datos: PerfilParticipante) {
    const [f] = await this.db.insert(participantProfiles).values({ personId: id, isMember: datos.esMiembro, talents: datos.talentos })
      .onConflictDoUpdate({ target: participantProfiles.personId, set: { isMember: datos.esMiembro, talents: datos.talentos } }).returning()
    return { esMiembro: f.isMember, talentos: f.talents }
  }
  async quitarParticipante(id: string) {
    await this.db.delete(participantProfiles).where(eq(participantProfiles.personId, id))
  }
  async voluntario(id: string): Promise<VoluntarioConActividad | null> {
    const [f] = await this.db.select(columnasVoluntario).from(volunteerProfiles)
      .where(eq(volunteerProfiles.personId, id)).limit(1)
    return f ? aVoluntario(f) : null
  }
  async guardarVoluntario(id: string, datos: PerfilVoluntario, reactivadoEn?: string) {
    const valores = { areaId: datos.areaId, status: datos.estado, skills: datos.habilidades,
      availableDays: datos.diasDisponibles, joinedOn: datos.ingresoEn,
      ...(reactivadoEn ? { reactivatedOn: reactivadoEn } : {}) }
    await this.db.insert(volunteerProfiles).values({ personId: id, ...valores })
      .onConflictDoUpdate({ target: volunteerProfiles.personId, set: valores })
    return (await this.voluntario(id))!
  }
  async cargos(id: string) {
    const filas = await this.db.select().from(leaderAssignments)
      .where(eq(leaderAssignments.personId, id)).orderBy(asc(leaderAssignments.id))
    return filas.map(aCargo)
  }
}
