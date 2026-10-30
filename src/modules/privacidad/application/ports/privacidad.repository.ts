import type { StakeScope } from '../../../auth/domain/auth.domain'
import type { Consentimiento, EstadoArco, SolicitudArco, TipoArco } from '../../domain/privacidad'

export interface PersonaPrivacidad {
  id: string
  estacaId: string
  nombreCompleto: string
  dniCifrado: string | null
  tipoDocumento: 'DNI' | 'CE' | 'PASAPORTE' | null
  telefono: string | null
  correo: string | null
  fechaNacimiento: string | null
  direccion: string | null
  anonimizadaEn: Date | null
}

export interface FiltroArco {
  personaId?: string
  estacaId?: string
  tipo?: TipoArco
  estado?: EstadoArco
  page: number
  limit: number
}

export abstract class PrivacidadRepository {
  abstract persona(id: string, scope: StakeScope): Promise<PersonaPrivacidad | null>
  abstract consentimientos(personaId: string, scope: StakeScope): Promise<Consentimiento[]>
  abstract registrarConsentimiento(datos: {
    personaId: string; finalidad: string; versionTexto: string; canal: string; registradoPor: string
  }, scope: StakeScope): Promise<Consentimiento | null>
  abstract revocarConsentimiento(id: string, scope: StakeScope): Promise<Consentimiento | null>
  abstract crearSolicitud(datos: {
    personaId: string; tipo: TipoArco; recibidaEn: Date; venceEn: Date
  }, scope: StakeScope): Promise<SolicitudArco | null>
  abstract solicitudes(filtro: FiltroArco, scope: StakeScope): Promise<{ items: SolicitudArco[]; total: number }>
  abstract solicitud(id: string, scope: StakeScope): Promise<SolicitudArco | null>
  abstract responsableValido(id: string): Promise<boolean>
  abstract asignar(id: string, responsableId: string, scope: StakeScope): Promise<SolicitudArco | null>
  abstract finalizar(id: string, estado: 'resuelta' | 'rechazada', motivo: string,
    scope: StakeScope, anonimizar: boolean): Promise<SolicitudArco | null>
}
