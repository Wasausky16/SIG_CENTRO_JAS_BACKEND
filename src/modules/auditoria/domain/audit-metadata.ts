const camposPermitidos = new Set([
  'nombreCompleto', 'dni', 'telefono', 'correo', 'fechaNacimiento', 'direccion', 'fotoClave',
  'contactoEmergenciaNombre', 'contactoEmergenciaTelefono', 'estacaId', 'barrioId', 'notas',
  'email', 'displayName', 'role', 'stakeId'
])

export function validarMetadata(metadata: { campos?: string[]; motivo?: string } | undefined): void {
  if (!metadata) return
  if (Object.keys(metadata).some((clave) => clave !== 'campos' && clave !== 'motivo') ||
    (metadata.motivo !== undefined &&
      (typeof metadata.motivo !== 'string' || metadata.motivo.trim().length < 10 ||
        metadata.motivo.trim().length > 200)) ||
    (metadata.campos !== undefined &&
      (!Array.isArray(metadata.campos) || metadata.campos.some((campo) => !camposPermitidos.has(campo))))) {
    throw new Error('Metadata de auditoría no permitida')
  }
}
