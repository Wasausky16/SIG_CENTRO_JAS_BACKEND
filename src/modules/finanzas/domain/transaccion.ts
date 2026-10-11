export type TipoTransaccion = 'Ingreso' | 'Egreso'
export type MetodoPago = 'Transferencia Bancaria' | 'Billetera Digital' | 'Efectivo' | 'Tarjeta'

export interface Transaccion {
  id: string
  tipo: TipoTransaccion
  categoriaId: string | null
  importe: string
  fecha: string
  descripcion: string
  actividadId: string | null
  estacaId: string | null
  metodoPago: MetodoPago
  comprobante: string | null
  creadoEn: Date
  actualizadoEn: Date
}

export function filaCsv(campos: string[]): string {
  return campos.map((valor) => {
    const seguro = /^[\s]*[=+\-@]/u.test(valor) ? `'${valor}` : valor
    return `"${seguro.replaceAll('"', '""')}"`
  }).join(',')
}
