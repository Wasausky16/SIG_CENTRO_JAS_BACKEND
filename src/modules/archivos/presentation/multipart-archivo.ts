import { BadRequestException } from '@nestjs/common'

export interface ArchivoMultipart {
  datos: Buffer
  // Nombre que declaró el cliente, ya saneado; solo sirve para mostrarlo. Nunca decide dónde se guarda.
  nombre: string | null
}

const NOMBRE_MAX = 120

// Quita rutas y caracteres de control o de cabecera: el nombre se muestra y se devuelve en Content-Disposition.
export function sanearNombre(crudo: string | null | undefined): string | null {
  const base = (crudo ?? '').split(/[\\/]/).pop() ?? ''
  const limpio = base.replace(/[\p{Cc}";\\]/gu, '').trim().slice(0, NOMBRE_MAX)
  return limpio && !/^\.+$/.test(limpio) ? limpio : null
}

// Un único campo binario con el nombre indicado; rechaza multipart con más partes o fuera del tope.
export function extraerArchivo(body: unknown, contentType: unknown,
  opciones: { campo: string; maxBytes: number }): ArchivoMultipart {
  if (!Buffer.isBuffer(body) || typeof contentType !== 'string') throw new BadRequestException('Se requiere multipart')
  const boundary = /^multipart\/form-data;\s*boundary=(?:"([A-Za-z0-9'()+_,./:=?-]{1,70})"|([A-Za-z0-9'()+_,./:=?-]{1,70}))$/i
    .exec(contentType)?.slice(1).find(Boolean)
  if (!boundary) throw new BadRequestException('Límite multipart inválido')
  const inicio = Buffer.from(`--${boundary}\r\n`)
  if (!body.subarray(0, inicio.length).equals(inicio)) throw new BadRequestException('Multipart inválido')
  const finCabeceras = body.indexOf('\r\n\r\n', inicio.length)
  if (finCabeceras < 0 || finCabeceras - inicio.length > 2048) throw new BadRequestException('Multipart inválido')
  const cabeceras = body.toString('latin1', inicio.length, finCabeceras)
  const forma = new RegExp(String.raw`^content-disposition:\s*form-data;\s*name="${opciones.campo}"` +
    String.raw`(?:;\s*filename="([^"\r\n]*)")?\r\ncontent-type:\s*[^\r\n]+$`, 'i')
  const coincidencia = forma.exec(cabeceras)
  if (!coincidencia) throw new BadRequestException(`Se requiere un único archivo ${opciones.campo}`)
  const cierre = Buffer.from(`\r\n--${boundary}--\r\n`)
  if (!body.subarray(body.length - cierre.length).equals(cierre)) throw new BadRequestException('Multipart inválido')
  const datos = body.subarray(finCabeceras + 4, body.length - cierre.length)
  if (datos.length === 0 || datos.length > opciones.maxBytes) {
    throw new BadRequestException('Archivo demasiado grande o vacío')
  }
  if (datos.includes(Buffer.from(`\r\n--${boundary}\r\n`))) throw new BadRequestException('Se permite un único archivo')
  return { datos, nombre: sanearNombre(Buffer.from(coincidencia[1] ?? '', 'latin1').toString('utf8')) }
}
