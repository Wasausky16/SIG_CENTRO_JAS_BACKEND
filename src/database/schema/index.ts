// Única definición de tablas (Drizzle). Las migraciones se generan con `pnpm run db:generate`; nunca DDL a mano.
// Organizado por dominio para respetar el límite de tamaño por archivo.
export * from './identity'
export * from './activities'
export * from './finance'
export * from './meetings'
export * from './privacy'
export * from './assistant'
