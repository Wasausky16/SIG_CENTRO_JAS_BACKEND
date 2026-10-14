import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common'
import { AuditLog } from '../../auditoria/application/ports/audit-log'
import { ProveedorRepository, type DatosProveedor, type FiltroProveedores } from './ports/proveedor.repository'
import type { Cotizacion, Proveedor } from '../domain/proveedor'

@Injectable()
export class GestionarProveedores {
  constructor(private readonly repo: ProveedorRepository, private readonly audit: AuditLog) {}
  private respuesta(p: Proveedor) {
    return { ...p, creadoEn: p.creadoEn.toISOString(), actualizadoEn: p.actualizadoEn.toISOString() }
  }
  async listar(filtro: FiltroProveedores) {
    const { items, total } = await this.repo.listar(filtro)
    return { items: items.map((p) => this.respuesta(p)), total, page: filtro.page, limit: filtro.limit }
  }
  async obtener(id: string) {
    const p = await this.repo.buscar(id)
    if (!p) throw new NotFoundException('Proveedor no encontrado')
    return this.respuesta(p)
  }
  private async categoria(datos: Partial<DatosProveedor>) {
    if (datos.categoriaId && !await this.repo.categoriaValida(datos.categoriaId)) {
      throw new BadRequestException('Categoría inválida')
    }
  }
  async crear(datos: DatosProveedor, actorId: string) {
    await this.categoria(datos)
    const p = await this.repo.crear(datos, actorId)
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'proveedor.creado', entity: 'supplier', entityId: p.id })
    return this.respuesta(p)
  }
  async editar(id: string, datos: Partial<DatosProveedor>, actorId: string) {
    await this.categoria(datos)
    const p = await this.repo.editar(id, datos)
    if (!p) throw new NotFoundException('Proveedor no encontrado')
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'proveedor.editado', entity: 'supplier', entityId: id })
    return this.respuesta(p)
  }
  async eliminar(id: string, actorId: string) {
    if (!await this.repo.eliminar(id)) throw new NotFoundException('Proveedor no encontrado')
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'proveedor.eliminado', entity: 'supplier', entityId: id })
  }
  async cotizaciones(id: string, items: Omit<Cotizacion, 'id'>[], actorId: string) {
    const p = await this.repo.reemplazarCotizaciones(id, items)
    if (!p) throw new NotFoundException('Proveedor no encontrado')
    await this.audit.recordOrFail({ actorUserId: actorId, action: 'proveedor.cotizaciones_reemplazadas', entity: 'supplier', entityId: id })
    return this.respuesta(p)
  }
}
