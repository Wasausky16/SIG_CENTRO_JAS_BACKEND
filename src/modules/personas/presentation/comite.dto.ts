import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { revelarDocumentoSchema } from './persona.dto'

const uuid = z.uuid()
const fecha = z.iso.date()
export const comiteIdSchema = z.object({ id: uuid })
export const listarComiteSchema = z.object({
  q: z.string().trim().min(1).max(120).optional(),
  cargo: uuid.optional(), subcomiteId: uuid.optional(), alcance: z.enum(['centro', 'estaca', 'barrio']).optional(), activo: z.enum(['true', 'false']).transform((v) => v === 'true').optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})
// Documento de la persona: solo para cargos de Centro (Presidencia). El formato final lo valida el servidor según el tipo.
const documento = {
  dni: z.string().trim().toUpperCase().regex(/^[0-9A-Z]{6,12}$/).optional(),
  tipoDocumento: z.enum(['DNI', 'CE', 'PASAPORTE']).optional()
}
// Cuenta bancaria para depósitos: solo la Presidencia. Se aceptan 8 a 20 dígitos (espacios y guiones se ignoran);
// banco y número van siempre juntos.
const cuenta = {
  bancoId: uuid.optional(),
  cuentaBancaria: z.string().trim().transform((v) => v.replace(/[\s-]/g, '')).pipe(z.string().regex(/^[0-9]{8,20}$/)).optional()
}
const cuentaCompleta = (v: { bancoId?: string; cuentaBancaria?: string }) => !v.bancoId === !v.cuentaBancaria
const MENSAJE_CUENTA = 'El banco y el número de cuenta se envían juntos'
export const crearCargoComiteSchema = z.strictObject({
  personaId: uuid, positionId: uuid, estacaId: uuid.nullable(), barrioId: uuid.nullable().default(null), subcomiteId: uuid.nullable().default(null),
  iniciaEn: fecha.nullable().default(null), terminaEn: fecha.nullable().default(null),
  activo: z.boolean().default(true), ...documento, ...cuenta
}).refine(cuentaCompleta, MENSAJE_CUENTA).refine((v) => !v.iniciaEn || !v.terminaEn || v.iniciaEn <= v.terminaEn,
  'La fecha final debe ser posterior a la inicial')
export const editarCargoComiteSchema = z.strictObject({
  personaId: uuid.optional(), positionId: uuid.optional(), estacaId: uuid.nullable().optional(),
  barrioId: uuid.nullable().optional(), subcomiteId: uuid.nullable().optional(), iniciaEn: fecha.nullable().optional(),
  terminaEn: fecha.nullable().optional(), activo: z.boolean().optional(), ...documento, ...cuenta
}).refine(cuentaCompleta, MENSAJE_CUENTA).refine((v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')
const cargoRespuesta = z.object({
  id: uuid, personaId: uuid, nombreCompleto: z.string(), positionId: uuid, cargo: z.string(),
  estacaId: uuid.nullable(), barrioId: uuid.nullable(), estacaNombre: z.string(), barrioNombre: z.string().nullable(),
  subcomiteId: uuid.nullable(),
  subcomite: z.string().nullable(), telefono: z.string().nullable(), tieneFoto: z.boolean(),
  bancoId: uuid.nullable(), banco: z.string().nullable(), cuentaMascara: z.string().nullable(), iniciaEn: fecha.nullable(),
  terminaEn: fecha.nullable(), activo: z.boolean()
})
const alcance = z.enum(['centro', 'estaca', 'barrio'])
const posicionRespuesta = z.object({ id: uuid, nombre: z.string(), alcance, exclusiva: z.boolean(),
  subcomiteId: uuid.nullable(), activa: z.boolean() })
const nombreCargo = z.string().trim().min(3).max(120)
export const crearPosicionSchema = z.strictObject({
  nombre: nombreCargo, alcance, exclusiva: z.boolean().default(false), subcomiteId: uuid.nullable().default(null)
})
// El alcance no se cambia: las asignaciones ya hechas dependen de él.
export const editarPosicionSchema = z.strictObject({
  nombre: nombreCargo.optional(), exclusiva: z.boolean().optional(), subcomiteId: uuid.nullable().optional(),
  activa: z.boolean().optional()
}).refine((v) => Object.keys(v).length > 0, 'Se requiere al menos un cambio')
export const listarPosicionesSchema = z.object({
  incluirInactivos: z.enum(['true', 'false']).transform((v) => v === 'true').optional()
})
export class ComiteIdDto extends createZodDto(comiteIdSchema) {}
export class ListarComiteDto extends createZodDto(listarComiteSchema) {}
export class CrearCargoComiteDto extends createZodDto(crearCargoComiteSchema) {}
export class EditarCargoComiteDto extends createZodDto(editarCargoComiteSchema) {}
export class RevelarCuentaDto extends createZodDto(revelarDocumentoSchema) {}
export class CuentaReveladaDto extends createZodDto(z.object({ banco: z.string(), cuenta: z.string() })) {}
export class CargoComiteRespuestaDto extends createZodDto(cargoRespuesta) {}
export class ListaComiteDto extends createZodDto(z.object({ items: z.array(cargoRespuesta),
  total: z.number().int(), page: z.number().int(), limit: z.number().int() })) {}
export class PosicionComiteDto extends createZodDto(posicionRespuesta) {}
export class CrearPosicionDto extends createZodDto(crearPosicionSchema) {}
export class EditarPosicionDto extends createZodDto(editarPosicionSchema) {}
export class ListarPosicionesDto extends createZodDto(listarPosicionesSchema) {}
