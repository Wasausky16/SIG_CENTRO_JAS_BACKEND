import type { TipoFoto } from '../../domain/foto'

export abstract class AlmacenamientoArchivos {
  abstract guardar(datos: Buffer, tipo: TipoFoto): Promise<string>
  abstract leer(clave: string): Promise<Buffer | null>
  abstract borrar(clave: string): Promise<void>
}
