import { Inject, Injectable } from '@nestjs/common'
import { and, asc, eq, isNotNull, isNull, ne, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { DB, type Database } from '../../../database/database.module'
import { activities, catalogItems, financialTransactions, meetings, people,
  volunteerProfiles } from '../../../database/schema'
import { ordenAlfabetico } from '../../../database/text-search'
import { stakeFilter } from '../../../database/stake-scope'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { DatosExternosRepository } from '../application/ports/datos-externos.repository'
import type { EventoCalendario, FilaActividad, FilaFinanza, FilaVoluntario } from '../domain/integracion'

const DURACION_REUNION_MS = 2 * 60 * 60 * 1000
const incluirCentro = { includeCenter: true }

@Injectable()
export class DatosExternosDrizzleRepository extends DatosExternosRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async eventos(scope: StakeScope): Promise<EventoCalendario[]> {
    const [acts, reuniones] = await Promise.all([
      this.db.select({ id: activities.id, titulo: activities.title, lugar: activities.location,
        descripcion: activities.description, inicio: activities.startDate, fin: activities.endDate })
        .from(activities)
        .where(and(stakeFilter(activities.stakeId, scope, incluirCentro), isNotNull(activities.startDate),
          ne(activities.status, 'Cancelada')))
        .orderBy(asc(activities.startDate)),
      this.db.select({ id: meetings.id, titulo: meetings.title, lugar: meetings.location, inicio: meetings.startsAt })
        .from(meetings).where(stakeFilter(meetings.stakeId, scope, incluirCentro)).orderBy(asc(meetings.startsAt))
    ])
    return [
      ...acts.map((a): EventoCalendario => ({ clave: `actividad:${a.id}`, tipo: 'actividad', titulo: a.titulo,
        lugar: a.lugar, descripcion: a.descripcion, desde: a.inicio as string, hasta: a.fin, conHora: false })),
      // El resumen de la reunión puede contener datos sensibles: no se publica fuera del sistema.
      ...reuniones.map((r): EventoCalendario => ({ clave: `reunion:${r.id}`, tipo: 'reunion', titulo: r.titulo,
        lugar: r.lugar, descripcion: null, desde: r.inicio.toISOString(),
        hasta: new Date(r.inicio.getTime() + DURACION_REUNION_MS).toISOString(), conHora: true }))
    ]
  }

  async voluntarios(scope: StakeScope): Promise<FilaVoluntario[]> {
    const area = alias(catalogItems, 'area')
    const rol = alias(catalogItems, 'rol')
    const filas = await this.db.select({ id: people.id, nombre: people.fullName, area: area.label, rol: rol.label,
      estado: volunteerProfiles.status, habilidades: volunteerProfiles.skills, disponibilidad: volunteerProfiles.availability })
      .from(volunteerProfiles)
      .innerJoin(people, eq(people.id, volunteerProfiles.personId))
      .leftJoin(area, eq(area.id, volunteerProfiles.areaId))
      .leftJoin(rol, eq(rol.id, volunteerProfiles.roleId))
      .where(and(stakeFilter(people.stakeId, scope), eq(people.isActive, true), isNull(people.anonymizedAt)))
      .orderBy(ordenAlfabetico(people.fullName))
    return filas.map((f) => ({ id: f.id, nombre: f.nombre, area: f.area ?? '', rol: f.rol ?? '', estado: f.estado,
      habilidades: f.habilidades ?? [], disponibilidad: f.disponibilidad ?? '' }))
  }

  async actividades(scope: StakeScope): Promise<FilaActividad[]> {
    const tipo = alias(catalogItems, 'tipo')
    // El gasto real no se guarda: se calcula en SQL desde las transacciones de egreso.
    const gastado = sql<string>`coalesce((select sum(${financialTransactions.amount}) from ${financialTransactions}
      where ${financialTransactions.activityId} = ${activities.id} and ${financialTransactions.type} = 'Egreso'), 0)`
    const filas = await this.db.select({ codigo: activities.code, titulo: activities.title, tipo: tipo.label,
      inicio: activities.startDate, fin: activities.endDate, lugar: activities.location, estado: activities.status,
      presupuesto: activities.budgetEstimated, gastado, beneficiarios: activities.targetBeneficiaries })
      .from(activities).leftJoin(tipo, eq(tipo.id, activities.typeId))
      .where(stakeFilter(activities.stakeId, scope, incluirCentro)).orderBy(asc(activities.startDate))
    return filas.map((f) => ({ codigo: f.codigo, titulo: f.titulo, tipo: f.tipo ?? '', inicio: f.inicio ?? '',
      fin: f.fin ?? '', lugar: f.lugar ?? '', estado: f.estado, presupuesto: f.presupuesto ?? '0',
      gastado: String(f.gastado), beneficiarios: f.beneficiarios }))
  }

  async finanzas(scope: StakeScope): Promise<FilaFinanza[]> {
    const categoria = alias(catalogItems, 'categoria')
    const filas = await this.db.select({ id: financialTransactions.id, tipo: financialTransactions.type,
      categoria: categoria.label, monto: financialTransactions.amount, fecha: financialTransactions.occurredOn,
      descripcion: financialTransactions.description, actividad: activities.code,
      metodoPago: financialTransactions.paymentMethod, comprobante: financialTransactions.receiptNumber })
      .from(financialTransactions)
      .leftJoin(categoria, eq(categoria.id, financialTransactions.categoryId))
      .leftJoin(activities, eq(activities.id, financialTransactions.activityId))
      .where(stakeFilter(financialTransactions.stakeId, scope, incluirCentro))
      .orderBy(asc(financialTransactions.occurredOn))
    return filas.map((f) => ({ id: f.id, tipo: f.tipo, categoria: f.categoria ?? '', monto: f.monto, fecha: f.fecha,
      descripcion: f.descripcion, actividad: f.actividad ?? 'General', metodoPago: f.metodoPago,
      comprobante: f.comprobante ?? '' }))
  }
}
