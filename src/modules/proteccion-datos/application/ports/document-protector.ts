export const TIPOS_DOCUMENTO = ['DNI', 'CE', 'PASAPORTE'] as const
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number]

// Todos los métodos de cifrado e índice asumen DNI si no se indica el tipo (compatibilidad con datos existentes).
export abstract class DocumentProtector {
  abstract encrypt(plain: string, tipo?: TipoDocumento): string
  abstract decrypt(cipher: string, tipo?: TipoDocumento): string
  abstract blindIndex(plain: string, tipo?: TipoDocumento): string
  abstract mask(plain: string): string
  abstract validateDni(plain: string): boolean
  // Valida el formato del número según el tipo (DNI: 8 dígitos; CE: 9–12 alfanuméricos; pasaporte: 6–12).
  abstract validate(tipo: TipoDocumento, plain: string): boolean
  // Candidatos de tipo para un texto de búsqueda (p. ej. «12345678» → ['DNI']).
  abstract tiposPosibles(texto: string): TipoDocumento[]
}
