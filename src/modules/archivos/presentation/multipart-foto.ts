import { BadRequestException } from '@nestjs/common'
import { z } from 'zod'
import { MAX_FOTO_BYTES } from '../domain/foto'

const fotoBodySchema = z.instanceof(Buffer).refine((datos) => datos.length > 0 && datos.length <= MAX_FOTO_BYTES)

// Un único campo binario "foto". No interpreta ni conserva el nombre enviado por el cliente.
export function extraerFoto(body: unknown, contentType: unknown): Buffer {
  if (!Buffer.isBuffer(body) || typeof contentType !== 'string') throw new BadRequestException('Se requiere multipart')
  const boundary = /^multipart\/form-data;\s*boundary=(?:"([A-Za-z0-9'()+_,./:=?-]{1,70})"|([A-Za-z0-9'()+_,./:=?-]{1,70}))$/i
    .exec(contentType)?.slice(1).find(Boolean)
  if (!boundary) throw new BadRequestException('Límite multipart inválido')
  const inicio = Buffer.from(`--${boundary}\r\n`)
  if (!body.subarray(0, inicio.length).equals(inicio)) throw new BadRequestException('Multipart inválido')
  const finCabeceras = body.indexOf('\r\n\r\n', inicio.length)
  if (finCabeceras < 0 || finCabeceras - inicio.length > 2048) throw new BadRequestException('Multipart inválido')
  const cabeceras = body.toString('latin1', inicio.length, finCabeceras)
  if (!/^content-disposition:\s*form-data;\s*name="foto"(?:;\s*filename="[^"\r\n]*")?\r\ncontent-type:\s*[^\r\n]+$/i.test(cabeceras)) {
    throw new BadRequestException('Se requiere un único archivo foto')
  }
  const cierre = Buffer.from(`\r\n--${boundary}--\r\n`)
  if (!body.subarray(body.length - cierre.length).equals(cierre)) throw new BadRequestException('Multipart inválido')
  const datos = body.subarray(finCabeceras + 4, body.length - cierre.length)
  if (!fotoBodySchema.safeParse(datos).success) throw new BadRequestException('Foto demasiado grande o vacía')
  if (datos.includes(Buffer.from(`\r\n--${boundary}\r\n`))) throw new BadRequestException('Se permite un único archivo')
  return datos
}
