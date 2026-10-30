import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const uuid = z.uuid()
const fecha = z.iso.date()
const estado = z.enum(['Presente', 'Tarde', 'Ausente', 'Justificado'])
const registro = z.strictObject({
  personaId: uuid, estado, confirmado: z.boolean().default(false), notas: z.string().trim().max(2000).nullable().default(null)
})
const desglose = z.object({ barrioId: uuid.nullable(), esperados: z.number().int(),
  presentes: z.number().int(), porcentaje: z.string() })
const reporte = z.object({ id: uuid, actividadId: uuid, fecha, esperados: z.number().int(),
  presentes: z.number().int(), confirmados: z.number().int(), porcentaje: z.string(), porBarrio: z.array(desglose),
  notas: z.string().nullable(), generadoEn: z.iso.datetime() })

const filaListado = z.object({ nombre: z.string(), celular: z.string().nullable(), fechaNacimiento: fecha.nullable(),
  miembro: z.boolean(), edad: z.number().int().nullable(), estaca: z.string(), barrio: z.string().nullable() })

export class SesionParamsDto extends createZodDto(z.object({ id: uuid, fecha })) {}
export class PersonaParamsDto extends createZodDto(z.object({ id: uuid })) {}
export class RegistrosDto extends createZodDto(z.array(registro).max(1000).refine((items) =>
  new Set(items.map((i) => i.personaId)).size === items.length, 'Las personas no deben repetirse')) {}
export class NotasReporteDto extends createZodDto(z.strictObject({
  notas: z.string().trim().max(2000).nullable().default(null)
})) {}
export class SesionRespuestaDto extends createZodDto(z.object({
  actividadId: uuid, fecha, registros: z.array(registro.extend({ barrioId: uuid.nullable() }))
})) {}
export class ReporteRespuestaDto extends createZodDto(reporte) {}
export class FiltroReportesDto extends createZodDto(z.object({
  actividadId: uuid.optional(), page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20)
})) {}
export class ListaReportesDto extends createZodDto(z.object({
  items: z.array(reporte), total: z.number().int(), page: z.number().int(), limit: z.number().int()
})) {}
export class ListadoQueryDto extends createZodDto(z.object({ tipo: z.enum(['confirmados', 'asistencia']) })) {}
export class ListadoRespuestaDto extends createZodDto(z.object({
  actividadId: uuid, fecha, tipo: z.enum(['confirmados', 'asistencia']), confirmaron: z.number().int(),
  asistenciaReal: z.number().int(), enEsteReporte: z.number().int(), filas: z.array(filaListado)
})) {}
export class HistorialRespuestaDto extends createZodDto(z.object({
  items: z.array(z.object({ actividadId: uuid, fecha, estado, barrioId: uuid.nullable() })),
  total: z.number().int(), presentes: z.number().int()
})) {}
