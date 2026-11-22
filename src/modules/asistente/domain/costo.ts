import type { UsoModelo } from './asistente'

// USD por millón de tokens. Son precios de lista para ESTIMAR el gasto y aplicar el tope mensual;
// la factura real la emite el proveedor. Revisar al cambiar de modelo.
interface Precio { entrada: number; salida: number; cacheLectura: number; cacheEscritura: number }
const PRECIOS: Record<string, Precio> = {
  'claude-opus-5-5': { entrada: 4, salida: 20, cacheLectura: 0.2, cacheEscritura: 5 },
  'claude-sonnet-5-5': { entrada: 2, salida: 10, cacheLectura: 0.1, cacheEscritura: 2.5 },
  'claude-haiku-5-5': { entrada: 0.1, salida: 0.5, cacheLectura: 0.01, cacheEscritura: 0.125 },
  'claude-fable-5-2': { entrada: 8, salida: 40, cacheLectura: 0.2, cacheEscritura: 10 }
}
// Un modelo desconocido se estima con el precio más alto conocido: el tope falla hacia el lado seguro.
const PRECIO_CONSERVADOR: Precio = PRECIOS['claude-fable-5-2']

export function estimarCostoUsd(uso: UsoModelo): number {
  const precio = PRECIOS[uso.modelo] ?? PRECIO_CONSERVADOR
  const costo = (uso.tokensEntrada * precio.entrada + uso.tokensSalida * precio.salida +
    uso.tokensCacheLectura * precio.cacheLectura + uso.tokensCacheEscritura * precio.cacheEscritura) / 1_000_000
  return Math.round(costo * 1_000_000) / 1_000_000
}
