// Claves de objetos en el almacenamiento privado: UUID v4 + extensión permitida. Nunca se usa un nombre del cliente.
export const EXTENSIONES_ARCHIVO = ['jpg', 'png', 'webp', 'pdf', 'xlsx', 'xls'] as const
export type ExtensionArchivo = (typeof EXTENSIONES_ARCHIVO)[number]

const CLAVE = new RegExp(String.raw`^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(` +
  `${EXTENSIONES_ARCHIVO.join('|')})$`)

export const esClaveValida = (clave: string) => CLAVE.test(clave)
