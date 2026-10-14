import type { EventoCalendario, TokensGoogle } from '../../domain/integracion'

export abstract class GoogleCalendarClient {
  abstract urlAutorizacion(state: string): string
  abstract canjearCodigo(codigo: string): Promise<TokensGoogle>
  abstract renovar(refreshToken: string): Promise<{ accessToken: string; expiraEn: number }>
  abstract calendarioPrincipal(accessToken: string): Promise<{ id: string; correo: string }>
  // Upsert idempotente por `evento.clave`; devuelve true si actualizó uno existente.
  abstract guardarEvento(accessToken: string, calendarId: string, evento: EventoCalendario): Promise<boolean>
}

export abstract class OAuthStateSigner {
  abstract firmar(usuarioId: string): string
  // Devuelve true solo si la firma es válida, no expiró y pertenece a `usuarioId`.
  abstract verificar(state: string, usuarioId: string): boolean
}
