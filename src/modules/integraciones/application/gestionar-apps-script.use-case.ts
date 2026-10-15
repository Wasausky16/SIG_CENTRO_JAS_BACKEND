import { randomBytes } from 'node:crypto'
import { Injectable } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import type { StakeScope } from '../../auth/domain/auth.domain'
import { codigoAppsScript } from '../domain/apps-script-codigo'
import { esUrlAppsScript, IntegracionNoConfigurada, UrlAppsScriptInvalida,
  type Conexion } from '../domain/integracion'
import { AppsScriptClient } from './ports/apps-script.client'
import { ConexionRepository } from './ports/conexion.repository'
import { DatosExternosRepository } from './ports/datos-externos.repository'

const leerClave = (c: Conexion | null): string | null => {
  if (!c?.secreto) return null
  try { return (JSON.parse(c.secreto) as { clave?: string }).clave ?? null } catch { return null }
}
const leerUrl = (c: Conexion | null) => (typeof c?.config.webAppUrl === 'string' ? c.config.webAppUrl : '')

@Injectable()
export class GestionarAppsScript {
  constructor(private readonly repo: ConexionRepository, private readonly datos: DatosExternosRepository,
    private readonly cliente: AppsScriptClient, private readonly audit: AuditLog) {}

  async estado() {
    const c = await this.repo.buscar('apps_script', null)
    return { webAppUrl: leerUrl(c), configurada: Boolean(leerUrl(c) && leerClave(c)) }
  }

  // Devuelve el Code.gs con la clave de esta organización; la genera la primera vez.
  async codigo(actorId: string) {
    const actual = await this.repo.buscar('apps_script', null)
    let clave = leerClave(actual)
    if (!clave) {
      clave = randomBytes(24).toString('hex')
      await this.repo.guardar({ proveedor: 'apps_script', estacaId: null, secreto: JSON.stringify({ clave }),
        config: { webAppUrl: leerUrl(actual) }, actorId })
      await this.audit.record({ actorUserId: actorId, action: 'integracion.apps_script_clave_generada',
        entity: 'integracion' })
    }
    return { codigo: codigoAppsScript(clave) }
  }

  async guardarUrl(webAppUrl: string, actorId: string) {
    if (webAppUrl && !esUrlAppsScript(webAppUrl)) throw new UrlAppsScriptInvalida()
    const actual = await this.repo.buscar('apps_script', null)
    await this.repo.guardar({ proveedor: 'apps_script', estacaId: null, secreto: actual?.secreto ?? null,
      config: { webAppUrl }, actorId })
    await this.audit.record({ actorUserId: actorId, action: 'integracion.apps_script_configurada',
      entity: 'integracion' })
    return this.estado()
  }

  async sincronizar(scope: StakeScope, actorId: string) {
    const c = await this.repo.buscar('apps_script', null)
    const clave = leerClave(c)
    const url = leerUrl(c)
    if (!clave || !url) throw new IntegracionNoConfigurada('Apps Script')
    const [voluntarios, actividades, finanzas] = await Promise.all([
      this.datos.voluntarios(scope), this.datos.actividades(scope), this.datos.finanzas(scope)])
    const filas = {
      voluntarios: voluntarios.map((v) => [v.id, v.nombre, v.area, v.rol, v.estado, v.habilidades, v.disponibilidad]),
      actividades: actividades.map((a) => [a.codigo, a.titulo, a.tipo, a.inicio, a.fin, a.lugar, a.estado,
        a.presupuesto, a.gastado, a.beneficiarios]),
      finanzas: finanzas.map((f) => [f.id, f.tipo, f.categoria, f.monto, f.fecha, f.descripcion, f.actividad,
        f.metodoPago, f.comprobante])
    }
    await this.cliente.enviar(url, { clave, accion: 'syncAll', generadoEn: new Date().toISOString(), datos: filas })
    await this.audit.record({ actorUserId: actorId, action: 'integracion.apps_script_sincronizada', entity: 'integracion' })
    return { voluntarios: voluntarios.length, actividades: actividades.length, finanzas: finanzas.length }
  }
}
