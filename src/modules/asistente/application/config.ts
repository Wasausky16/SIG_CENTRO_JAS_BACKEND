// Límites y modelo del asistente, leídos del entorno una sola vez (ver config/env.ts).
export interface ConfigAsistente {
  activo: boolean
  modelo: string
  maxCaracteres: number
  cuotaDiaria: number
  // 0 bloquea el asistente; el gasto es un estimado con precios de lista.
  topeMensualUsd: number
  // Chat de Jasito: modelo propio (más barato) y su cuota diaria de mensajes con IA por usuario.
  modeloChat: string
  cuotaChatDiaria: number
}
export const ASISTENTE_CONFIG = Symbol('ASISTENTE_CONFIG')
export const MIN_CARACTERES_MINUTA = 20
// Los recordatorios cubren acuerdos de reuniones de los últimos dos meses.
export const VENTANA_SEGUIMIENTO_DIAS = 60
