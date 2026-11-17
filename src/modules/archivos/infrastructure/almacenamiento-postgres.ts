import { randomUUID } from 'node:crypto'
import { Inject, Injectable } from '@nestjs/common'
import { eq } from 'drizzle-orm'
import { DB, type Database } from '../../../database/database.module'
import { archivosPrivados } from '../../../database/schema'
import { esClaveValida, type ExtensionArchivo } from '../domain/archivo'
import { AlmacenamientoArchivos } from '../application/ports/almacenamiento-archivos'

// Almacenamiento en la propia base de datos: sobrevive a reinicios y redespliegues en hostings sin disco persistente.
@Injectable()
export class AlmacenamientoPostgres extends AlmacenamientoArchivos {
  constructor(@Inject(DB) private readonly db: Database) { super() }

  private validar(clave: string) {
    if (!esClaveValida(clave)) throw new Error('Clave de archivo inválida')
    return clave
  }

  async guardar(datos: Buffer, extension: ExtensionArchivo) {
    const clave = `${randomUUID()}.${extension}`
    await this.db.insert(archivosPrivados).values({ clave, datos })
    return clave
  }

  async leer(clave: string) {
    const [fila] = await this.db.select({ datos: archivosPrivados.datos }).from(archivosPrivados)
      .where(eq(archivosPrivados.clave, this.validar(clave))).limit(1)
    return fila?.datos ?? null
  }

  async borrar(clave: string) {
    await this.db.delete(archivosPrivados).where(eq(archivosPrivados.clave, this.validar(clave)))
  }
}
