import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, eq, exists, inArray } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import {
  attendance, catalogItems, leaderAssignments, leadershipPositions, participantProfiles,
  people, stakes, users, volunteerProfiles, wards
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import { contieneTexto, ordenAlfabetico } from '../../../database/text-search'
import type { StakeScope } from '../../auth/domain/auth.domain'
import type { Cargo, PerfilParticipante, PerfilVoluntario, Persona } from '../domain/persona'
import { PersonaDuplicada } from '../domain/persona'
import { type CambiosPersona, type FiltroPersonas, type NuevaPersona, PersonaRepository, type ResumenPerfiles } from '../application/ports/persona.repository'

type Fila = typeof people.$inferSelect
const aPersona = (f: Fila): Persona => ({
  id: f.id, nombreCompleto: f.fullName, tipoDocumento: f.documentType, dniCifrado: f.documentNumberEncrypted,
  dniIndice: f.documentNumberHash, telefono: f.phone, correo: f.email,
  fechaNacimiento: f.birthDate, direccion: f.address, fotoClave: f.photoKey,
  contactoEmergenciaNombre: f.emergencyContactName, contactoEmergenciaTelefono: f.emergencyContactPhone,
  estacaId: f.stakeId, barrioId: f.wardId, notas: f.notes, activo: f.isActive,
  creadoEn: f.createdAt, actualizadoEn: f.updatedAt
})
const aCargo = (f: typeof leaderAssignments.$inferSelect): Cargo => ({
  id: f.id, positionId: f.positionId, estacaId: f.stakeId, barrioId: f.wardId,
  iniciaEn: f.startsOn, terminaEn: f.endsOn, activo: f.isActive
})
function duplicado(error: unknown): never {
  const codigo = (error as { code?: string; cause?: { code?: string } })?.code ??
    (error as { cause?: { code?: string } })?.cause?.code
  if (codigo === '23505') throw new PersonaDuplicada()
  throw error
}

@Injectable()
export class PersonaDrizzleRepository extends PersonaRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async listar(f: FiltroPersonas, scope: StakeScope) {
    const estadoParticipante = f.estado ? eq(participantProfiles.status, f.estado as never) : undefined
    const estadoVoluntario = f.estado ? eq(volunteerProfiles.status, f.estado as never) : undefined
    const perfil = f.perfil === 'participante' ? exists(this.db.select({ id: participantProfiles.personId })
      .from(participantProfiles).where(and(eq(participantProfiles.personId, people.id), estadoParticipante))) :
      f.perfil === 'voluntario' ? exists(this.db.select({ id: volunteerProfiles.personId })
        .from(volunteerProfiles).where(and(eq(volunteerProfiles.personId, people.id), estadoVoluntario,
          f.areaId ? eq(volunteerProfiles.areaId, f.areaId) : undefined,
          f.rolId ? eq(volunteerProfiles.roleId, f.rolId) : undefined))) :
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
      this.db.select().from(volunteerProfiles).where(inArray(volunteerProfiles.personId, ids)),
      this.db.select({ personId: attendance.personId, total: count() }).from(attendance)
        .where(and(inArray(attendance.personId, ids), inArray(attendance.status, ['Presente', 'Tarde'])))
        .groupBy(attendance.personId)
    ])
    for (const f of participantes) {
      const r = resumen.get(f.personId)
      if (r) r.participante = { estado: f.status, talentos: f.talents }
    }
    for (const f of voluntarios) {
      const r = resumen.get(f.personId)
      if (r) r.voluntario = { areaId: f.areaId, rolId: f.roleId, estado: f.status, habilidades: f.skills,
        disponibilidad: f.availability, ingresoEn: f.joinedOn }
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
  async buscarPorIndice(indice: string) {
    const [fila] = await this.db.select({ id: people.id }).from(people)
      .where(eq(people.documentNumberHash, indice)).limit(1)
    return fila ?? null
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
  async catalogoValido(id: string, tipo: 'volunteer_area' | 'volunteer_role') {
    const [fila] = await this.db.select({ id: catalogItems.id }).from(catalogItems)
      .where(and(eq(catalogItems.id, id), eq(catalogItems.kind, tipo), eq(catalogItems.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async cargoValido(id: string) {
    const [fila] = await this.db.select({ id: leadershipPositions.id }).from(leadershipPositions)
      .where(and(eq(leadershipPositions.id, id), eq(leadershipPositions.isActive, true))).limit(1)
    return Boolean(fila)
  }
  async crear(datos: NuevaPersona) {
    try {
      const [fila] = await this.db.insert(people).values({
        fullName: datos.nombreCompleto, documentNumberEncrypted: datos.dniCifrado,
        documentType: datos.tipoDocumento, documentNumberHash: datos.dniIndice, phone: datos.telefono, email: datos.correo,
        birthDate: datos.fechaNacimiento, address: datos.direccion, photoKey: datos.fotoClave,
        emergencyContactName: datos.contactoEmergenciaNombre, emergencyContactPhone: datos.contactoEmergenciaTelefono,
        stakeId: datos.estacaId, wardId: datos.barrioId, notes: datos.notas, createdBy: datos.creadoPor
      }).returning()
      return aPersona(fila)
    } catch (error) { duplicado(error) }
  }
  async editar(id: string, c: CambiosPersona, scope: StakeScope) {
    try {
      const [fila] = await this.db.update(people).set({
        ...(c.nombreCompleto !== undefined && { fullName: c.nombreCompleto }),
        ...(c.dniCifrado !== undefined && { documentNumberEncrypted: c.dniCifrado }),
        ...(c.tipoDocumento !== undefined && { documentType: c.tipoDocumento }),
        ...(c.dniIndice !== undefined && { documentNumberHash: c.dniIndice }),
        ...(c.telefono !== undefined && { phone: c.telefono }),
        ...(c.correo !== undefined && { email: c.correo }),
        ...(c.fechaNacimiento !== undefined && { birthDate: c.fechaNacimiento }),
        ...(c.direccion !== undefined && { address: c.direccion }),
        ...(c.fotoClave !== undefined && { photoKey: c.fotoClave }),
        ...(c.contactoEmergenciaNombre !== undefined && { emergencyContactName: c.contactoEmergenciaNombre }),
        ...(c.contactoEmergenciaTelefono !== undefined && { emergencyContactPhone: c.contactoEmergenciaTelefono }),
        ...(c.estacaId !== undefined && { stakeId: c.estacaId }),
        ...(c.barrioId !== undefined && { wardId: c.barrioId }),
        ...(c.notas !== undefined && { notes: c.notas }),
        ...(c.activo !== undefined && { isActive: c.activo }), updatedAt: new Date()
      }).where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).returning()
      return fila ? aPersona(fila) : null
    } catch (error) { duplicado(error) }
  }
  async participante(id: string): Promise<PerfilParticipante | null> {
    const [f] = await this.db.select().from(participantProfiles).where(eq(participantProfiles.personId, id)).limit(1)
    return f ? { estado: f.status, talentos: f.talents } : null
  }
  async guardarParticipante(id: string, datos: PerfilParticipante) {
    const [f] = await this.db.insert(participantProfiles).values({ personId: id, status: datos.estado, talents: datos.talentos })
      .onConflictDoUpdate({ target: participantProfiles.personId, set: { status: datos.estado, talents: datos.talentos } }).returning()
    return { estado: f.status, talentos: f.talents }
  }
  async quitarParticipante(id: string) {
    await this.db.delete(participantProfiles).where(eq(participantProfiles.personId, id))
  }
  async voluntario(id: string): Promise<PerfilVoluntario | null> {
    const [f] = await this.db.select().from(volunteerProfiles).where(eq(volunteerProfiles.personId, id)).limit(1)
    return f ? { areaId: f.areaId, rolId: f.roleId, estado: f.status, habilidades: f.skills,
      disponibilidad: f.availability, ingresoEn: f.joinedOn } : null
  }
  async guardarVoluntario(id: string, datos: PerfilVoluntario) {
    const valores = { areaId: datos.areaId, roleId: datos.rolId, status: datos.estado,
      skills: datos.habilidades, availability: datos.disponibilidad, joinedOn: datos.ingresoEn }
    const [f] = await this.db.insert(volunteerProfiles).values({ personId: id, ...valores })
      .onConflictDoUpdate({ target: volunteerProfiles.personId, set: valores }).returning()
    return { areaId: f.areaId, rolId: f.roleId, estado: f.status, habilidades: f.skills,
      disponibilidad: f.availability, ingresoEn: f.joinedOn }
  }
  async cargos(id: string) {
    const filas = await this.db.select().from(leaderAssignments)
      .where(eq(leaderAssignments.personId, id)).orderBy(asc(leaderAssignments.id))
    return filas.map(aCargo)
  }
}
