import type { SalidaExtraccion } from '../../domain/asistente'
import type { SalidaChat, TurnoChat } from '../../domain/chat'

export interface EntradaExtraccion {
  tituloReunion: string
  // Fechas YYYY-MM-DD. La próxima reunión sirve para resolver "para la próxima reunión".
  fechaReunion: string
  proximaReunion: string
  // Solo nombres: el modelo nunca recibe ids, correos, teléfonos ni documentos.
  integrantes: string[]
  minuta: string
}

export interface EntradaChat {
  // Rol del usuario en el sistema (admin, presidenta…): ajusta qué se le explica.
  rol: string
  hoy: string
  // Fragmentos de la guía del sistema relevantes para la pregunta (ya filtrados; el modelo no ve el resto).
  guia: string
  // Datos del usuario (acuerdos y plazos), solo si la pregunta los necesita.
  datos: string | null
  historial: TurnoChat[]
  mensaje: string
}

// Puerto del modelo de lenguaje. El negocio no sabe qué proveedor hay detrás; cambiarlo es un adaptador nuevo.
export abstract class LlmClient {
  /** Falso cuando no hay credenciales: permite responder "no disponible" sin intentar la llamada. */
  abstract disponible(): boolean
  /** Lanza AsistenteNoDisponible, ProveedorIAError o RespuestaIAInvalida; nunca devuelve éxito simulado. */
  abstract extraerAcuerdos(entrada: EntradaExtraccion): Promise<SalidaExtraccion>
  /** Responde una pregunta del chat. Mismos errores que extraerAcuerdos. */
  abstract conversar(entrada: EntradaChat): Promise<SalidaChat>
}
