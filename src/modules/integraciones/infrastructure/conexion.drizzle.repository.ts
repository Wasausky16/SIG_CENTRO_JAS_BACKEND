import { Inject, Injectable } from '@nestjs/common'
import { and, eq, isNull } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { integrationConnections } from '../../../database/schema'
import { SecretProtector } from '../../proteccion-datos/application/ports/secret-protector'
import { type GuardarConexion, ConexionRepository } from '../application/ports/conexion.repository'
import type { Conexion, Proveedor } from '../domain/integracion'

type Fila = typeof integrationConnections.$inferSelect

@Injectable()
export class ConexionDrizzleRepository extends ConexionRepository {
  constructor(@Inject(DB) private readonly db: Database, private readonly secretos: SecretProtector) { super() }

  async buscar(proveedor: Proveedor, estacaId: string | null) {
    const [fila] = await this.db.select().from(integrationConnections).where(this.clave(proveedor, estacaId)).limit(1)
    return fila ? this.convertir(fila) : null
  }

  async guardar(datos: GuardarConexion) {
    const secreto = datos.secreto === null ? null : this.secretos.seal(datos.secreto)
    const existente = await this.buscar(datos.proveedor, datos.estacaId)
    if (existente) {
      const [fila] = await this.db.update(integrationConnections)
        .set({ encryptedSecret: secreto, config: datos.config, updatedAt: new Date() })
        .where(eq(integrationConnections.id, existente.id)).returning()
      return this.convertir(fila)
    }
    const [fila] = await this.db.insert(integrationConnections).values({ provider: datos.proveedor,
      stakeId: datos.estacaId, encryptedSecret: secreto, config: datos.config, createdBy: datos.actorId }).returning()
    return this.convertir(fila)
  }

  async eliminar(proveedor: Proveedor, estacaId: string | null) {
    const borradas = await this.db.delete(integrationConnections).where(this.clave(proveedor, estacaId))
      .returning({ id: integrationConnections.id })
    return borradas.length > 0
  }

  private clave(proveedor: Proveedor, estacaId: string | null) {
    return and(eq(integrationConnections.provider, proveedor),
      estacaId ? eq(integrationConnections.stakeId, estacaId) : isNull(integrationConnections.stakeId))
  }

  private convertir(f: Fila): Conexion {
    return { id: f.id, proveedor: f.provider as Proveedor, estacaId: f.stakeId,
      secreto: f.encryptedSecret ? this.secretos.open(f.encryptedSecret) : null,
      config: (f.config as Record<string, unknown> | null) ?? {}, actualizadoEn: f.updatedAt }
  }
}
