import { randomUUID } from 'node:crypto'
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { Inject, Injectable } from '@nestjs/common'
import { ENV } from '../../../config/config.module'
import type { Env } from '../../../config/env'
import { tipoDeClave, type TipoFoto } from '../domain/foto'
import { AlmacenamientoArchivos } from '../application/ports/almacenamiento-archivos'

@Injectable()
export class AlmacenamientoLocal extends AlmacenamientoArchivos {
  private readonly directorio: string
  constructor(@Inject(ENV) env: Env) {
    super()
    this.directorio = resolve(env.ARCHIVOS_DIR)
  }

  private ruta(clave: string) {
    if (!tipoDeClave(clave)) throw new Error('Clave de foto inválida')
    return join(this.directorio, clave)
  }

  async guardar(datos: Buffer, tipo: TipoFoto) {
    const extension = tipo === 'image/jpeg' ? 'jpg' : tipo === 'image/png' ? 'png' : 'webp'
    const clave = `${randomUUID()}.${extension}`
    await mkdir(this.directorio, { recursive: true, mode: 0o700 })
    await writeFile(this.ruta(clave), datos, { flag: 'wx', mode: 0o600 })
    return clave
  }

  async leer(clave: string) {
    try { return await readFile(this.ruta(clave)) } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
      throw error
    }
  }

  async borrar(clave: string) {
    try { await unlink(this.ruta(clave)) } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
}
