import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'

const conteo = z.object({ estado: z.string(), total: z.number().int() })
const dinero = z.string()

export class ResumenPanelDto extends createZodDto(z.object({
  personas: z.object({
    total: z.number().int(), participantesActivos: z.number().int(), voluntariosActivos: z.number().int()
  }),
  actividades: z.object({
    total: z.number().int(), enCurso: z.number().int(), proximas: z.number().int(),
    porEstado: z.array(conteo),
    siguientes: z.array(z.object({
      id: z.uuid(), codigo: z.string(), titulo: z.string(), fecha: z.iso.date().nullable(), estado: z.string()
    }))
  }),
  asistencia: z.object({ registros: z.number().int(), presentes: z.number().int(), porEstado: z.array(conteo) }),
  asistenciaPorEstaca: z.array(z.object({ estacaId: z.uuid(), estaca: z.string(), registros: z.number().int(),
    presentes: z.number().int(), confirmaron: z.number().int(), porcentaje: z.number().int() })),
  finanzas: z.object({
    ingresos: dinero, egresos: dinero, balance: dinero,
    mensual: z.array(z.object({ mes: z.string(), ingresos: dinero, egresos: dinero }))
  }).nullable()
})) {}

export class ConsultaPlantillaDto extends createZodDto(z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50)
})) {}

const fila = z.object({
  id: z.uuid(), codigo: z.string(), titulo: z.string(), fecha: z.iso.date().nullable(), estado: z.string(),
  presupuestoEstimado: dinero, gastado: dinero, saldo: dinero,
  asistentesMeta: z.number().int(), asistentesReales: z.number().int(),
  costoPorAsistente: dinero.nullable(), tasaAsistencia: z.number().int(),
  calificacion: z.enum(['Excelente', 'Bueno', 'Regular', 'Sobregiro'])
})

export class PlantillaDto extends createZodDto(z.object({
  items: z.array(fila), total: z.number().int(), page: z.number().int(), limit: z.number().int(),
  totales: z.object({
    presupuesto: dinero, gastado: dinero, saldo: dinero, asistentesMeta: z.number().int(),
    asistentesReales: z.number().int(), costoPorAsistente: dinero.nullable(), tasaAsistencia: z.number().int()
  }),
  moneda: z.literal('PEN')
})) {}
