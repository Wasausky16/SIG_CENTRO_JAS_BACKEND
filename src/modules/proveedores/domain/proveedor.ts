export interface Cotizacion {
  id: string
  servicio: string
  precio: string
  unidad: string
}
export interface Proveedor {
  id: string
  nombre: string
  contacto: string
  telefono: string
  correo: string | null
  categoriaId: string | null
  direccion: string | null
  ruc: string | null
  calificacion: number
  notas: string | null
  cotizaciones: Cotizacion[]
  creadoEn: Date
  actualizadoEn: Date
}
