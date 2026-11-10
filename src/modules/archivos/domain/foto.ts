import { esClaveValida, type ExtensionArchivo } from './archivo'

export const MAX_FOTO_BYTES = 2 * 1024 * 1024

export type TipoFoto = 'image/jpeg' | 'image/png' | 'image/webp'

export function detectarTipoFoto(datos: Buffer): TipoFoto | null {
  if (datos.length >= 3 && datos.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg'
  if (datos.length >= 8 && datos.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png'
  if (datos.length >= 12 && datos.toString('ascii', 0, 4) === 'RIFF' &&
    datos.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  return null
}

export function extensionDeFoto(tipo: TipoFoto): ExtensionArchivo {
  return tipo === 'image/jpeg' ? 'jpg' : tipo === 'image/png' ? 'png' : 'webp'
}

export function tipoDeClave(clave: string): TipoFoto | null {
  if (!esClaveValida(clave) || !/\.(jpg|png|webp)$/.test(clave)) return null
  return clave.endsWith('.jpg') ? 'image/jpeg' : clave.endsWith('.png') ? 'image/png' : 'image/webp'
}

export class FotoInvalida extends Error { constructor() { super('Foto inválida: se requiere JPEG, PNG o WebP de hasta 2 MB') } }
export class FotoNoEncontrada extends Error { constructor() { super('Foto no encontrada') } }
export class PersonaNoEncontrada extends Error { constructor() { super('Persona no encontrada') } }
