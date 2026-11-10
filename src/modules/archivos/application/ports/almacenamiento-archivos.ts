import type { ExtensionArchivo } from '../../domain/archivo'

export abstract class AlmacenamientoArchivos {
  abstract guardar(datos: Buffer, extension: ExtensionArchivo): Promise<string>
  abstract leer(clave: string): Promise<Buffer | null>
  abstract borrar(clave: string): Promise<void>
}
