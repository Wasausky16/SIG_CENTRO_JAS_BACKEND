import { Inject, Injectable } from '@nestjs/common'
import { and, count, desc, eq, exists, inArray, isNull } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import { DB, type Database } from '../../../database/database.module'
import { consents, dataSubjectRequests, participantProfiles, people, users, volunteerProfiles } from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { DocumentProtector } from '../../proteccion-datos/application/ports/document-protector'
import type { Consentimiento, EstadoArco, SolicitudArco, TipoArco } from '../domain/privacidad'
import { type FiltroArco, PrivacidadRepository } from '../application/ports/privacidad.repository'

const tipos = { acceso: 'Acceso', rectificacion: 'Rectificación', cancelacion: 'Cancelación', oposicion: 'Oposición' } as const
const estados = { recibida: 'Recibida', en_proceso: 'En Proceso', resuelta: 'Atendida', rechazada: 'Rechazada' } as const
type FilaSolicitud = typeof dataSubjectRequests.$inferSelect
const aSolicitud = (f: FilaSolicitud): SolicitudArco => ({
  id: f.id, personaId: f.personId,
  tipo: (Object.keys(tipos) as TipoArco[]).find((t) => tipos[t] === f.type)!,
  estado: (Object.keys(estados) as EstadoArco[]).find((e) => estados[e] === f.status)!,
  recibidaEn: f.receivedAt, venceEn: f.dueAt!, resueltaEn: f.resolvedAt,
  responsableId: f.handledBy, motivo: f.resolution
})
type FilaConsentimiento = typeof consents.$inferSelect
const aConsentimiento = (f: FilaConsentimiento): Consentimiento => ({
  id: f.id, personaId: f.personId, finalidad: f.purpose, versionTexto: f.policyVersion,
  canal: f.channel, registradoPor: f.collectedBy, otorgadoEn: f.grantedAt, revocadoEn: f.revokedAt
})

@Injectable()
export class PrivacidadDrizzleRepository extends PrivacidadRepository {
  constructor(@Inject(DB) private readonly db: Database, private readonly dni: DocumentProtector) { super() }

  async persona(id: string, scope: StakeScope) {
    const [f] = await this.db.select({ id: people.id, estacaId: people.stakeId,
      nombreCompleto: people.fullName, dniCifrado: people.documentNumberEncrypted, tipoDocumento: people.documentType,
      telefono: people.phone, correo: people.email, fechaNacimiento: people.birthDate,
      direccion: people.address, anonimizadaEn: people.anonymizedAt })
      .from(people).where(and(eq(people.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return f ?? null
  }

  async consentimientos(personaId: string, scope: StakeScope) {
    const filas = await this.db.select({ consentimiento: consents }).from(consents)
      .innerJoin(people, eq(consents.personId, people.id))
      .where(and(eq(consents.personId, personaId), stakeFilter(people.stakeId, scope)))
      .orderBy(desc(consents.grantedAt), desc(consents.id))
    return filas.map(({ consentimiento }) => aConsentimiento(consentimiento))
  }

  async registrarConsentimiento(datos: {
    personaId: string; finalidad: string; versionTexto: string; canal: string; registradoPor: string
  }, scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [persona] = await tx.select({ id: people.id }).from(people)
        .where(and(eq(people.id, datos.personaId), stakeFilter(people.stakeId, scope))).for('update').limit(1)
      if (!persona) return null
      const [fila] = await tx.insert(consents).values({ personId: datos.personaId, purpose: datos.finalidad,
        policyVersion: datos.versionTexto, channel: datos.canal, collectedBy: datos.registradoPor }).returning()
      return aConsentimiento(fila)
    })
  }

  async revocarConsentimiento(id: string, scope: StakeScope) {
    const [fila] = await this.db.update(consents).set({ revokedAt: new Date() })
      .where(and(eq(consents.id, id), isNull(consents.revokedAt),
        // El alcance se aplica dentro de la escritura, incluso si la persona cambia de Estaca.
        exists(this.db.select({ id: people.id }).from(people)
          .where(and(eq(people.id, consents.personId), stakeFilter(people.stakeId, scope))))))
      .returning()
    return fila ? aConsentimiento(fila) : null
  }

  async crearSolicitud(datos: { personaId: string; tipo: TipoArco; recibidaEn: Date; venceEn: Date },
    scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [persona] = await tx.select({ id: people.id }).from(people)
        .where(and(eq(people.id, datos.personaId), stakeFilter(people.stakeId, scope))).for('update').limit(1)
      if (!persona) return null
      const [fila] = await tx.insert(dataSubjectRequests).values({ personId: datos.personaId,
        type: tipos[datos.tipo], receivedAt: datos.recibidaEn, dueAt: datos.venceEn }).returning()
      return aSolicitud(fila)
    })
  }

  async solicitudes(f: FiltroArco, scope: StakeScope) {
    const condicion = and(stakeFilter(people.stakeId, scope),
      f.personaId ? eq(dataSubjectRequests.personId, f.personaId) : undefined,
      f.estacaId ? eq(people.stakeId, f.estacaId) : undefined,
      f.tipo ? eq(dataSubjectRequests.type, tipos[f.tipo]) : undefined,
      f.estado ? eq(dataSubjectRequests.status, estados[f.estado]) : undefined)
    const [filas, [conteo]] = await Promise.all([
      this.db.select({ solicitud: dataSubjectRequests }).from(dataSubjectRequests)
        .innerJoin(people, eq(dataSubjectRequests.personId, people.id)).where(condicion)
        .orderBy(desc(dataSubjectRequests.receivedAt), desc(dataSubjectRequests.id))
        .limit(f.limit).offset((f.page - 1) * f.limit),
      this.db.select({ total: count() }).from(dataSubjectRequests)
        .innerJoin(people, eq(dataSubjectRequests.personId, people.id)).where(condicion)
    ])
    return { items: filas.map(({ solicitud }) => aSolicitud(solicitud)), total: conteo.total }
  }

  async solicitud(id: string, scope: StakeScope) {
    const [fila] = await this.db.select({ solicitud: dataSubjectRequests }).from(dataSubjectRequests)
      .innerJoin(people, eq(dataSubjectRequests.personId, people.id))
      .where(and(eq(dataSubjectRequests.id, id), stakeFilter(people.stakeId, scope))).limit(1)
    return fila ? aSolicitud(fila.solicitud) : null
  }

  async responsableValido(id: string) {
    const [fila] = await this.db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, id), eq(users.isActive, true),
        inArray(users.role, ['admin', 'presidenta', 'secretaria']))).limit(1)
    return Boolean(fila)
  }

  async asignar(id: string, responsableId: string, scope: StakeScope) {
    return this.db.transaction(async (tx) => {
      const [visible] = await tx.select({ id: dataSubjectRequests.id }).from(dataSubjectRequests)
        .innerJoin(people, eq(dataSubjectRequests.personId, people.id))
        .where(and(eq(dataSubjectRequests.id, id), stakeFilter(people.stakeId, scope)))
        .for('update').limit(1)
      if (!visible) return null
      const [fila] = await tx.update(dataSubjectRequests).set({ handledBy: responsableId, status: 'En Proceso' })
        .where(and(eq(dataSubjectRequests.id, id), eq(dataSubjectRequests.status, 'Recibida'))).returning()
      if (!fila) return null
      return aSolicitud(fila)
    })
  }

  async finalizar(id: string, estado: 'resuelta' | 'rechazada', motivo: string,
    scope: StakeScope, anonimizar: boolean) {
    return this.db.transaction(async (tx) => {
      const [visible] = await tx.select({ solicitud: dataSubjectRequests, estacaId: people.stakeId })
        .from(dataSubjectRequests).innerJoin(people, eq(dataSubjectRequests.personId, people.id))
        .where(and(eq(dataSubjectRequests.id, id), stakeFilter(people.stakeId, scope)))
        .for('update').limit(1)
      if (!visible || visible.solicitud.status !== 'En Proceso') return null
      if (anonimizar) {
        await tx.update(people).set({ fullName: 'Persona anonimizada',
          documentType: 'DNI', documentNumberEncrypted: this.dni.encrypt('00000000'), documentNumberHash: randomUUID(),
          phone: null, email: null, birthDate: null, address: null, photoKey: null,
          emergencyContactName: null, emergencyContactPhone: null, notes: null,
          isActive: false, anonymizedAt: new Date(), updatedAt: new Date() })
          .where(and(eq(people.id, visible.solicitud.personId), stakeFilter(people.stakeId, scope)))
        await tx.update(participantProfiles).set({ talents: null })
          .where(eq(participantProfiles.personId, visible.solicitud.personId))
        await tx.update(volunteerProfiles).set({ skills: null, availability: null })
          .where(eq(volunteerProfiles.personId, visible.solicitud.personId))
      }
      const [fila] = await tx.update(dataSubjectRequests).set({ status: estados[estado],
        resolution: motivo, resolvedAt: new Date() }).where(eq(dataSubjectRequests.id, id)).returning()
      return aSolicitud(fila)
    })
  }
}
