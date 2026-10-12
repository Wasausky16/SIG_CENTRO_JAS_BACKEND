import { Injectable } from '@nestjs/common'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { calificar, celdaCsv, type FilaPlantilla, tasaAsistencia } from '../domain/panel'
import { type FilaMatriz, PanelRepository } from './ports/panel.repository'

const ENCABEZADOS = ['Código', 'Actividad', 'Fecha', 'Estado', 'Presupuesto (S/)', 'Gastado (S/)', 'Saldo (S/)',
  'Meta de asistentes', 'Asistentes reales', 'Costo por asistente (S/)', 'Tasa de asistencia (%)', 'Calificación']

function aFila(f: FilaMatriz): FilaPlantilla {
  const saldo = Number(f.presupuestoEstimado) - Number(f.gastado)
  const tasa = tasaAsistencia(f.asistentesMeta, f.asistentesReales)
  return {
    id: f.id, codigo: f.codigo, titulo: f.titulo, fecha: f.fecha, estado: f.estado,
    presupuestoEstimado: f.presupuestoEstimado, gastado: f.gastado, saldo: saldo.toFixed(2),
    asistentesMeta: f.asistentesMeta, asistentesReales: f.asistentesReales,
    costoPorAsistente: f.asistentesReales > 0 ? (Number(f.gastado) / f.asistentesReales).toFixed(2) : null,
    tasaAsistencia: tasa, calificacion: calificar(saldo, tasa)
  }
}

@Injectable()
export class ConsultarPanel {
  constructor(private readonly repo: PanelRepository) {}

  resumen(scope: StakeScope, conFinanzas: boolean) {
    return this.repo.resumen(scope, conFinanzas, new Date().toISOString().slice(0, 10))
  }

  async plantilla(scope: StakeScope, page: number, limit: number) {
    const r = await this.repo.matriz(scope, page, limit)
    const saldo = Number(r.totales.presupuesto) - Number(r.totales.gastado)
    return {
      items: r.items.map(aFila), total: r.total, page, limit,
      totales: {
        presupuesto: r.totales.presupuesto, gastado: r.totales.gastado, saldo: saldo.toFixed(2),
        asistentesMeta: r.totales.asistentesMeta, asistentesReales: r.totales.asistentesReales,
        costoPorAsistente: r.totales.asistentesReales > 0
          ? (Number(r.totales.gastado) / r.totales.asistentesReales).toFixed(2) : null,
        tasaAsistencia: tasaAsistencia(r.totales.asistentesMeta, r.totales.asistentesReales)
      },
      moneda: 'PEN' as const
    }
  }

  async exportar(scope: StakeScope) {
    const filas = (await this.repo.matrizCompleta(scope)).map(aFila)
    return [ENCABEZADOS.map(celdaCsv).join(','),
      ...filas.map((f) => [f.codigo, f.titulo, f.fecha, f.estado, f.presupuestoEstimado, f.gastado, f.saldo,
        f.asistentesMeta, f.asistentesReales, f.costoPorAsistente, f.tasaAsistencia, f.calificacion]
        .map(celdaCsv).join(','))].join('\r\n') + '\r\n'
  }
}
