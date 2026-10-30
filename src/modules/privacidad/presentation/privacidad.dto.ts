import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const tipo = z.enum(['acceso', 'rectificacion', 'cancelacion', 'oposicion'])
const estado = z.enum(['recibida', 'en_proceso', 'resuelta', 'rechazada'])
const fecha = z.iso.datetime()
export class PrivacidadPersonaIdDto extends createZodDto(z.strictObject({ personaId: uuid })) {}
export class PrivacidadRecursoIdDto extends createZodDto(z.strictObject({ id: uuid })) {}
export class PrivacidadRegistrarConsentimientoDto extends createZodDto(z.strictObject({
  finalidad: z.string().trim().min(3).max(500),
  versionTexto: z.string().trim().min(1).max(100),
  canal: z.string().trim().min(2).max(100)
})) {}
export class PrivacidadConsentimientoDto extends createZodDto(z.strictObject({
  id: uuid, personaId: uuid, finalidad: z.string(), versionTexto: z.string(), canal: z.string(),
  registradoPor: uuid.nullable(), otorgadoEn: fecha, revocadoEn: fecha.nullable()
})) {}
export class PrivacidadCrearSolicitudDto extends createZodDto(z.strictObject({ tipo })) {}
export class PrivacidadListarSolicitudesDto extends createZodDto(z.strictObject({
  personaId: uuid.optional(), estacaId: uuid.optional(), tipo: tipo.optional(), estado: estado.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class PrivacidadAsignarDto extends createZodDto(z.strictObject({ responsableId: uuid })) {}
export class PrivacidadFinalizarDto extends createZodDto(z.strictObject({ motivo: z.string().trim().min(10).max(2000) })) {}
export class PrivacidadSolicitudDto extends createZodDto(z.strictObject({
  id: uuid, personaId: uuid, tipo, estado, recibidaEn: fecha, venceEn: fecha,
  resueltaEn: fecha.nullable(), responsableId: uuid.nullable(), motivo: z.string().optional()
})) {}
export class PrivacidadListaSolicitudesDto extends createZodDto(z.strictObject({
  items: z.array(z.object({ id: uuid, personaId: uuid, tipo, estado, recibidaEn: fecha,
    venceEn: fecha, resueltaEn: fecha.nullable(), responsableId: uuid.nullable(), motivo: z.string().optional() })),
  total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
export class PrivacidadAccesoDto extends createZodDto(z.strictObject({
  personaId: uuid, nombreCompleto: z.string(), dni: z.string().optional(), telefono: z.string().optional(),
  correo: z.string().optional(), fechaNacimiento: z.string().optional(),
  direccion: z.string().optional(),
  estacaId: uuid
})) {}
