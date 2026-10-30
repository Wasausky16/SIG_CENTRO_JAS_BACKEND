import { Inject, Injectable } from '@nestjs/common'
import { and, asc, count, desc, eq, gte, sql } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import {
  activities, attendance, financialTransactions, participantProfiles, people, stakes, volunteerProfiles
} from '../../../database/schema'
import { stakeFilter } from '../../../database/stake-scope'
import { ordenAlfabetico } from '../../../database/text-search'
import { estadoVoluntarioSql } from '../../../database/volunteer-activity'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { PanelRepository, type AsistenciaEstaca, type FilaMatriz, type ResumenPanel } from '../application/ports/panel.repository'

// Drizzle no califica la tabla en subconsultas de una sola tabla: se correlaciona a mano con "activities"."id".
const gastado = sql<string>`coalesce((select sum(${financialTransactions.amount})
  from ${financialTransactions} where ${financialTransactions.activityId} = "activities"."id"
  and ${financialTransactions.type} = 'Egreso'), 0)::numeric(12,2)`
const reales = sql<number>`(select count(*)::integer from ${attendance}
  where ${attendance.activityId} = "activities"."id" and ${attendance.status} in ('Presente', 'Tarde'))`

function ultimosSeisMeses(): string[] {
  const hoy = new Date()
  return Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth() - (5 - i), 1))
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
  })
}

@Injectable()
export class PanelDrizzleRepository extends PanelRepository {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  async resumen(scope: StakeScope, conFinanzas: boolean, hoy: string): Promise<ResumenPanel> {
    const alcancePersonas = and(stakeFilter(people.stakeId, scope), eq(people.isActive, true))
    const alcanceActividades = stakeFilter(activities.stakeId, scope, { includeCenter: true })

    const [[total], [participantes], [voluntarios], porEstadoAct, siguientes, porEstadoAsis, [proximas]] =
      await Promise.all([
        this.db.select({ n: count() }).from(people).where(alcancePersonas),
        this.db.select({ n: count() }).from(participantProfiles)
          .innerJoin(people, eq(people.id, participantProfiles.personId))
          .where(alcancePersonas),
        this.db.select({ n: count() }).from(volunteerProfiles)
          .innerJoin(people, eq(people.id, volunteerProfiles.personId))
          .where(and(alcancePersonas, sql`${estadoVoluntarioSql} = 'Activo'`)),
        this.db.select({ estado: activities.status, total: count() }).from(activities)
          .where(alcanceActividades).groupBy(activities.status),
        this.db.select({ id: activities.id, codigo: activities.code, titulo: activities.title,
          fecha: activities.startDate, estado: activities.status }).from(activities)
          .where(and(alcanceActividades, gte(activities.startDate, hoy)))
          .orderBy(asc(activities.startDate)).limit(5),
        this.db.select({ estado: attendance.status, total: count() }).from(attendance)
          .innerJoin(activities, eq(activities.id, attendance.activityId))
          .where(alcanceActividades).groupBy(attendance.status),
        this.db.select({ n: count() }).from(activities)
          .where(and(alcanceActividades, eq(activities.status, 'Planificada'), gte(activities.startDate, hoy)))
      ])

    const enEstado = (estado: string) => porEstadoAct.find((x) => x.estado === estado)?.total ?? 0
    const presentes = porEstadoAsis.filter((x) => x.estado === 'Presente' || x.estado === 'Tarde')
      .reduce((suma, x) => suma + x.total, 0)

    return {
      personas: { total: total.n, participantesActivos: participantes.n, voluntariosActivos: voluntarios.n },
      actividades: {
        total: porEstadoAct.reduce((suma, x) => suma + x.total, 0), enCurso: enEstado('En Curso'),
        proximas: proximas.n, porEstado: porEstadoAct, siguientes
      },
      asistencia: {
        registros: porEstadoAsis.reduce((suma, x) => suma + x.total, 0), presentes, porEstado: porEstadoAsis
      },
      asistenciaPorEstaca: await this.asistenciaPorEstaca(scope),
      finanzas: conFinanzas ? await this.finanzas(scope) : null
    }
  }

  // Una fila por Estaca activa del alcance, aunque no tenga registros, para que el panel muestre las 7.
  private async asistenciaPorEstaca(scope: StakeScope): Promise<AsistenciaEstaca[]> {
    const presente = sql`${attendance.status} in ('Presente', 'Tarde')`
    const [estacas, sumas] = await Promise.all([
      this.db.select({ id: stakes.id, nombre: stakes.name }).from(stakes)
        .where(and(eq(stakes.isActive, true), stakeFilter(stakes.id, scope))).orderBy(ordenAlfabetico(stakes.name)),
      this.db.select({ estacaId: people.stakeId, registros: count(),
        presentes: sql<number>`(count(*) filter (where ${presente}))::integer`,
        confirmaron: sql<number>`(count(*) filter (where ${attendance.confirmed}))::integer` })
        .from(attendance).innerJoin(people, eq(people.id, attendance.personId))
        .innerJoin(activities, eq(activities.id, attendance.activityId))
        .where(and(stakeFilter(people.stakeId, scope), stakeFilter(activities.stakeId, scope, { includeCenter: true })))
        .groupBy(people.stakeId)
    ])
    const porEstaca = new Map(sumas.map((s) => [s.estacaId, s]))
    return estacas.map((e) => {
      const s = porEstaca.get(e.id)
      const registros = s?.registros ?? 0
      const presentes = s?.presentes ?? 0
      return { estacaId: e.id, estaca: e.nombre, registros, presentes, confirmaron: s?.confirmaron ?? 0,
        porcentaje: registros > 0 ? Math.round((presentes / registros) * 100) : 0 }
    })
  }

  private async finanzas(scope: StakeScope): Promise<NonNullable<ResumenPanel['finanzas']>> {
    const meses = ultimosSeisMeses()
    const alcance = stakeFilter(financialTransactions.stakeId, scope, { includeCenter: true })
    const mes = sql<string>`to_char(${financialTransactions.occurredOn}, 'YYYY-MM')`
    const suma = (tipo: 'Ingreso' | 'Egreso') => sql<string>`coalesce(sum(${financialTransactions.amount})
      filter (where ${financialTransactions.type} = ${tipo}), 0)::numeric(14,2)`
    const [[totales], filas] = await Promise.all([
      this.db.select({ ingresos: suma('Ingreso'), egresos: suma('Egreso') })
        .from(financialTransactions).where(alcance),
      this.db.select({ mes, ingresos: suma('Ingreso'), egresos: suma('Egreso') })
        .from(financialTransactions)
        .where(and(alcance, gte(financialTransactions.occurredOn, `${meses[0]}-01`)))
        .groupBy(mes)
    ])
    const porMes = new Map(filas.map((f) => [f.mes, f]))
    return {
      ingresos: totales.ingresos, egresos: totales.egresos,
      balance: (Number(totales.ingresos) - Number(totales.egresos)).toFixed(2),
      mensual: meses.map((m) => ({ mes: m, ingresos: porMes.get(m)?.ingresos ?? '0.00',
        egresos: porMes.get(m)?.egresos ?? '0.00' }))
    }
  }

  private seleccion() {
    return {
      id: activities.id, codigo: activities.code, titulo: activities.title, fecha: activities.startDate,
      estado: activities.status,
      presupuestoEstimado: sql<string>`coalesce(${activities.budgetEstimated}, 0)::numeric(12,2)`,
      gastado, asistentesMeta: sql<number>`coalesce(${activities.targetAttendance}, 0)::integer`,
      asistentesReales: reales
    }
  }

  async matriz(scope: StakeScope, page: number, limit: number) {
    const where = stakeFilter(activities.stakeId, scope, { includeCenter: true })
    const [items, [conteo], [sumas]] = await Promise.all([
      this.db.select(this.seleccion()).from(activities).where(where)
        .orderBy(desc(activities.startDate), desc(activities.id)).limit(limit).offset((page - 1) * limit),
      this.db.select({ n: count() }).from(activities).where(where),
      this.db.select({
        presupuesto: sql<string>`coalesce(sum(${activities.budgetEstimated}), 0)::numeric(14,2)`,
        gastado: sql<string>`coalesce(sum(${gastado}), 0)::numeric(14,2)`,
        asistentesMeta: sql<number>`coalesce(sum(${activities.targetAttendance}), 0)::integer`,
        asistentesReales: sql<number>`coalesce(sum(${reales}), 0)::integer`
      }).from(activities).where(where)
    ])
    return { items, total: conteo.n, totales: sumas }
  }

  async matrizCompleta(scope: StakeScope): Promise<FilaMatriz[]> {
    return this.db.select(this.seleccion()).from(activities)
      .where(stakeFilter(activities.stakeId, scope, { includeCenter: true }))
      .orderBy(desc(activities.startDate), desc(activities.id))
  }
}
