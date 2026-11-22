import { createZodDto } from 'nestjs-zod'
import { z } from 'zod'
import { ESTADOS_JASITO, MAX_MENSAJE_CHAT, MAX_TEXTO_TURNO, MAX_TURNOS_HISTORIAL } from '../domain/chat'

const uuid = z.uuid()

export class ReunionIdDto extends createZodDto(z.object({ id: uuid })) {}
export class EjecucionIdDto extends createZodDto(z.object({ id: uuid })) {}

// El tope real depende de ASISTENTE_MAX_CARACTERES; este límite duro solo evita cuerpos desmesurados.
export class AnalizarMinutaDto extends createZodDto(z.strictObject({ texto: z.string().min(1).max(50000) })) {}

const cantidad = z.number().int().min(0).max(100)
export class RevisionDto extends createZodDto(z.strictObject({ aceptados: cantidad, editados: cantidad, descartados: cantidad })) {}

const integrante = z.object({ id: uuid, nombre: z.string() })
const propuesta = z.object({
  texto: z.string(),
  responsableId: uuid.nullable(),
  responsableMencionado: z.string().nullable(),
  candidatos: z.array(integrante),
  plazo: z.iso.date().nullable(),
  requiereRevision: z.boolean(),
  motivosRevision: z.array(z.string())
})
export class BorradorRespuestaDto extends createZodDto(z.object({
  ejecucionId: uuid,
  resumen: z.string(),
  acuerdos: z.array(propuesta),
  advertencias: z.array(z.string()),
  uso: z.object({ modelo: z.string(), tokensEntrada: z.number().int(), tokensSalida: z.number().int(),
    costoEstimadoUsd: z.number() })
})) {}

const estadoAcuerdo = z.enum(['Pendiente', 'En Progreso', 'Reportado', 'Cumplido', 'Cancelado'])
const recordatorio = z.object({
  acuerdoId: uuid, reunionId: uuid, reunionTitulo: z.string(), texto: z.string(),
  responsableId: uuid.nullable(), responsableNombre: z.string().nullable(), plazo: z.iso.date().nullable(),
  estado: estadoAcuerdo, nivel: z.enum(['vencido', 'vence_hoy', 'vence_pronto', 'pendiente']),
  diasRestantes: z.number().int().nullable(), mensaje: z.string(), esMio: z.boolean()
})
const porVerificar = z.object({
  acuerdoId: uuid, reunionId: uuid, reunionTitulo: z.string(), texto: z.string(), responsableId: uuid.nullable(),
  responsableNombre: z.string().nullable(), plazo: z.iso.date().nullable(), reportadoEn: z.iso.datetime().nullable(),
  nota: z.string().nullable(), esMio: z.boolean()
})
const resumenReunion = z.object({
  reunionId: uuid, titulo: z.string(), fecha: z.iso.date(), total: z.number().int(),
  cumplidos: z.number().int(), porVerificar: z.number().int(), evaluables: z.number().int(), enProgreso: z.number().int(), pendientes: z.number().int(),
  cancelados: z.number().int(), vencidos: z.number().int(),
  porcentajeAtendido: z.number().int(), porcentajeCumplido: z.number().int()
})
export class SeguimientoRespuestaDto extends createZodDto(z.object({
  hoy: z.iso.date(), personaId: uuid.nullable(), recordatorios: z.array(recordatorio), porVerificar: z.array(porVerificar), resumenes: z.array(resumenReunion)
})) {}

export class EstadoRespuestaDto extends createZodDto(z.object({
  disponible: z.boolean(), motivo: z.string().nullable(), modelo: z.string(), maxCaracteres: z.number().int(),
  cuotaDiaria: z.number().int(), usadosHoy: z.number().int(),
  modeloChat: z.string(), cuotaChatDiaria: z.number().int(), usadosChatHoy: z.number().int()
})) {}

const turno = z.strictObject({ rol: z.enum(['usuario', 'asistente']), texto: z.string().max(MAX_TEXTO_TURNO) })
// Los máximos son los del dominio (que vuelve a validar); aquí solo se acota el cuerpo.
export class ChatDto extends createZodDto(z.strictObject({
  mensaje: z.string().min(1).max(MAX_MENSAJE_CHAT * 2),
  historial: z.array(turno).max(MAX_TURNOS_HISTORIAL * 2).default([])
})) {}

export class ChatRespuestaDto extends createZodDto(z.object({
  respuesta: z.string(),
  estado: z.enum(ESTADOS_JASITO),
  sugerencias: z.array(z.string()),
  acciones: z.array(z.object({ texto: z.string(), ruta: z.string() })),
  // 'ia' = respondió el modelo; 'basico' = respuesta fija del sistema (sin IA, sin gasto).
  modo: z.enum(['ia', 'basico']),
  // Por qué se respondió en modo básico, para mostrarlo a la persona; null en modo IA.
  aviso: z.string().nullable(),
  fuentes: z.array(z.enum(['guia', 'seguimiento'])),
  uso: z.object({ modelo: z.string(), tokensEntrada: z.number().int(), tokensSalida: z.number().int(),
    costoEstimadoUsd: z.number() }).nullable()
})) {}
