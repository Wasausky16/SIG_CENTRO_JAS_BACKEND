import type { SalidaExtraccion } from '../../domain/asistente'

export interface EntradaExtraccion {
  tituloReunion: string
  // Fechas YYYY-MM-DD. La próxima reunión sirve para resolver "para la próxima reunión".
  fechaReunion: string
  proximaReunion: string
  // Solo nombres: el modelo nunca recibe ids, correos, teléfonos ni documentos.
  integrantes: string[]
  minuta: string
}

// Puerto del modelo de lenguaje. El negocio no sabe qué proveedor hay detrás; cambiarlo es un adaptador nuevo.
export abstract class LlmClient {
  /** Falso cuando no hay credenciales: permite responder "no disponible" sin intentar la llamada. */
  abstract disponible(): boolean
  /** Lanza AsistenteNoDisponible, ProveedorIAError o RespuestaIAInvalida; nunca devuelve éxito simulado. */
  abstract extraerAcuerdos(entrada: EntradaExtraccion): Promise<SalidaExtraccion>
}
