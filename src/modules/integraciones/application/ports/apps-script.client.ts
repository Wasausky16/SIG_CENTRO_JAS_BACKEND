export interface PayloadAppsScript {
  clave: string
  accion: 'syncAll'
  generadoEn: string
  datos: Record<string, unknown[]>
}

export abstract class AppsScriptClient {
  // Lanza ProveedorExternoError si la Web App no confirma (nunca devuelve éxito simulado).
  abstract enviar(webAppUrl: string, payload: PayloadAppsScript): Promise<void>
}
