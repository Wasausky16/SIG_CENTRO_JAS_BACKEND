const camposPermitidos = new Set([
  'nombreCompleto', 'dni', 'telefono', 'correo', 'fechaNacimiento', 'direccion', 'fotoClave',
  'contactoEmergenciaNombre', 'contactoEmergenciaTelefono', 'estacaId', 'barrioId', 'notas',
  'email', 'displayName', 'role', 'stakeId'
])

export function validarMetadata(metadata: { campos?: string[] } | undefined): void {
  if (!metadata) return
  if (Object.keys(metadata).some((clave) => clave !== 'campos') ||
    (metadata.campos !== undefined &&
      (!Array.isArray(metadata.campos) || metadata.campos.some((campo) => !camposPermitidos.has(campo))))) {
    throw new Error('Metadata de auditoría no permitida')
  }
}
