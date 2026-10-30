import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { DIAS_SEMANA } from '../domain/persona'

const uuid = z.uuid()
const fecha = z.iso.date()
const tipoDocumentoSchema = z.enum(['DNI', 'CE', 'PASAPORTE'])
export const personaIdSchema = z.object({ id: uuid })
export const revelarDocumentoSchema = z.strictObject({ motivo: z.string().trim().min(10).max(200) })
export const listarPersonasSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  estacaId: uuid.optional(), barrioId: uuid.optional(),
  perfil: z.enum(['participante', 'voluntario', 'lider']).optional(),
  // Estado del perfil: de participante o de voluntario, según `perfil`.
  estado: z.enum(['Activo', 'Inactivo']).optional(),
  miembro: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  areaId: uuid.optional(),
  activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})
export const crearPersonaSchema = z.strictObject({
  nombreCompleto: z.string().trim().min(2).max(200),
  // El documento ya no se pide aquí: solo lo registran los miembros de la Presidencia (módulo comité).
  telefono: z.string().trim().max(40).nullable().optional(),
  correo: z.email().max(254).nullable().optional(),
  fechaNacimiento: fecha.nullable().optional(),
  contactoEmergenciaNombre: z.string().trim().max(200).nullable().optional(),
  contactoEmergenciaTelefono: z.string().trim().max(40).nullable().optional(),
  estacaId: uuid, barrioId: uuid.nullable().optional(),
  notas: z.string().trim().max(2000).nullable().optional()
})
export const editarPersonaSchema = crearPersonaSchema.partial().refine(
  (valor) => Object.keys(valor).length > 0, 'Se requiere al menos un cambio'
)
export const participanteSchema = z.strictObject({
  esMiembro: z.boolean().default(true),
  talentos: z.array(z.string().trim().min(1).max(100)).max(50).nullable().default(null)
})
export const voluntarioSchema = z.strictObject({
  areaId: uuid.nullable().default(null),
  estado: z.enum(['Activo', 'Inactivo']).default('Activo'),
  habilidades: z.array(z.string().trim().min(1).max(100)).max(50).nullable().default(null),
  diasDisponibles: z.array(z.enum(DIAS_SEMANA)).max(7)
    .refine((dias) => new Set(dias).size === dias.length, 'Los días no pueden repetirse').nullable().default(null),
  ingresoEn: fecha.nullable().default(null)
})
const cargoSchema = z.strictObject({
  positionId: uuid, estacaId: uuid.nullable().default(null), barrioId: uuid.nullable().default(null),
  iniciaEn: fecha.nullable().default(null), terminaEn: fecha.nullable().default(null),
  activo: z.boolean().default(true)
}).refine((v) => !v.iniciaEn || !v.terminaEn || v.iniciaEn <= v.terminaEn,
  'La fecha final debe ser posterior a la inicial')

const respuestaPersona = z.object({
  id: uuid, nombreCompleto: z.string(), tipoDocumento: tipoDocumentoSchema.nullable(), dni: z.string().nullable(),
  telefono: z.string().nullable(),
  correo: z.string().nullable(), fechaNacimiento: fecha.nullable(),
  fotoClave: z.string().nullable(), contactoEmergenciaNombre: z.string().nullable(),
  contactoEmergenciaTelefono: z.string().nullable(), estacaId: uuid, barrioId: uuid.nullable(),
  notas: z.string().nullable(), activo: z.boolean(), creadoEn: z.iso.datetime(), actualizadoEn: z.iso.datetime()
})
const respuestaCreada = respuestaPersona.extend({
  // Personas del alcance con el mismo nombre y fecha de nacimiento, o el mismo celular (aviso, no bloquea el alta).
  posiblesDuplicados: z.array(z.object({ id: uuid, nombreCompleto: z.string() }))
})
// El estado del voluntario es el real (incluye la inactividad automática); la última actividad lo explica.
const voluntarioRespuesta = voluntarioSchema.extend({ ultimaActividadEn: fecha.nullable() })
const respuestaDetalle = respuestaPersona.extend({
  participante: participanteSchema.nullable(), voluntario: voluntarioRespuesta.nullable(),
  cargos: z.array(cargoSchema.extend({ id: uuid }))
})

export class PersonaIdDto extends createZodDto(personaIdSchema) {}
export class RevelarDocumentoDto extends createZodDto(revelarDocumentoSchema) {}
export class DocumentoReveladoDto extends createZodDto(z.object({ documento: z.string().regex(/^[0-9A-Z]{6,12}$/), tipoDocumento: tipoDocumentoSchema })) {}
export class ListarPersonasDto extends createZodDto(listarPersonasSchema) {}
export class CrearPersonaDto extends createZodDto(crearPersonaSchema) {}
export class EditarPersonaDto extends createZodDto(editarPersonaSchema) {}
export class ParticipanteDto extends createZodDto(participanteSchema) {}
export class VoluntarioDto extends createZodDto(voluntarioSchema) {}
export class VoluntarioRespuestaDto extends createZodDto(voluntarioRespuesta) {}
export class PersonaRespuestaDto extends createZodDto(respuestaPersona) {}
export class PersonaCreadaDto extends createZodDto(respuestaCreada) {}
export class PersonaDetalleDto extends createZodDto(respuestaDetalle) {}
export class ListaPersonasDto extends createZodDto(z.object({
  items: z.array(respuestaPersona.extend({
    participante: participanteSchema.nullable(), voluntario: voluntarioRespuesta.nullable(),
    asistencias: z.number().int().min(0)
  })), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
