import { DomainError } from '../../../common/domain-error'

// 'Reportado' = el responsable dice que lo hizo; 'Cumplido' = una persona autorizada lo VERIFICÓ.
export type EstadoAcuerdo = 'Pendiente' | 'En Progreso' | 'Reportado' | 'Cumplido' | 'Cancelado'
export interface Reunion {
  id: string; titulo: string; iniciaEn: Date; tipoId: string | null; estacaId: string | null
  lugar: string | null; liderId: string | null; resumen: string | null; proximaEl: string | null
  creadoEn: Date; actualizadoEn: Date
}
export interface Acuerdo {
  id: string; reunionId: string; texto: string; responsableId: string | null
  plazo: string | null; estado: EstadoAcuerdo; tareaId: string | null
  reportadoEn: Date | null; notaReporte: string | null; verificadoEn: Date | null
  creadoEn: Date; actualizadoEn: Date
}
export class ReunionNoEncontrada extends DomainError {
  constructor() { super('Reunión no encontrada') }
}
export class AcuerdoNoEncontrado extends DomainError {
  constructor() { super('Acuerdo no encontrado') }
}
export class ReferenciaReunionInvalida extends DomainError {
  constructor() { super('Referencia inválida, fuera de alcance o persona que no integra la Presidencia') }
}
export class AcuerdoYaVinculado extends DomainError {
  constructor() { super('El acuerdo ya tiene una tarea') }
}
export class TransicionAcuerdoInvalida extends DomainError {
  constructor(motivo: string) { super(motivo) }
}
