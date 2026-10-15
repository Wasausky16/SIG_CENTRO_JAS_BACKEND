import { DomainError } from '../../../common/domain-error'

export const PROVEEDORES = ['trello', 'apps_script', 'google'] as const
export type Proveedor = (typeof PROVEEDORES)[number]

// Conexión de la organización con un proveedor externo. `estacaId` nulo = del Centro.
export interface Conexion {
  id: string
  proveedor: Proveedor
  estacaId: string | null
  // Secreto ya descifrado: nunca sale de la capa de aplicación ni llega a una respuesta HTTP.
  secreto: string | null
  config: Record<string, unknown>
  actualizadoEn: Date
}

export interface CredencialesTrello { apiKey: string; token: string }
export interface ConfigTrello {
  boardId: string
  boardName: string
  listTodoId: string
  listDoingId: string
  listDoneId: string
}
export interface TableroTrello { id: string; name: string; url: string }
export interface ListaTrello { id: string; name: string }

export class IntegracionNoConfigurada extends DomainError {
  constructor(proveedor: string) { super(`La integración con ${proveedor} no está configurada`) }
}
export class ProveedorExternoError extends DomainError {
  constructor(proveedor: string) { super(`El servicio externo de ${proveedor} no respondió correctamente`) }
}

export const NOMBRE_SISTEMA = 'SIG JAS'
export const ZONA_HORARIA = 'America/Lima'

// Evento exportable (actividad o reunión). `desde`/`hasta`: fecha YYYY-MM-DD si dura el día, o instante ISO si tiene hora.
export interface EventoCalendario {
  clave: string
  tipo: 'actividad' | 'reunion'
  titulo: string
  lugar: string | null
  descripcion: string | null
  desde: string
  hasta: string | null
  conHora: boolean
}

// Filas minimizadas para Apps Script: sin documento, teléfono, correo ni contacto de emergencia.
export interface FilaVoluntario {
  id: string; nombre: string; area: string; rol: string; estado: string; habilidades: string[]; disponibilidad: string
}
export interface FilaActividad {
  codigo: string; titulo: string; tipo: string; inicio: string; fin: string; lugar: string; estado: string
  presupuesto: string; gastado: string; beneficiarios: number | null
}
export interface FilaFinanza {
  id: string; tipo: string; categoria: string; monto: string; fecha: string; descripcion: string
  actividad: string; metodoPago: string; comprobante: string
}

export interface TokensGoogle { refreshToken: string; accessToken: string; expiraEn: number }

export class EstadoOAuthInvalido extends DomainError {
  constructor() { super('La autorización de Google no es válida o expiró; vuelve a iniciarla') }
}

// El backend solo envía datos a Web Apps de Google Apps Script (evita SSRF hacia otros destinos).
export function esUrlAppsScript(valor: string): boolean {
  try {
    const url = new URL(valor)
    return url.protocol === 'https:' && url.hostname === 'script.google.com' && url.pathname.includes('/macros/')
  } catch { return false }
}

export class UrlAppsScriptInvalida extends DomainError {
  constructor() { super('La URL debe ser la de una aplicación web de Google Apps Script (script.google.com)') }
}
