// Genera openapi/openapi.json sin levantar el servidor: es el contrato que consume el frontend.
import 'reflect-metadata'
import { mkdirSync, writeFileSync } from 'node:fs'

// Valores ficticios solo para poder construir la app (no se conecta a ninguna BD).
process.env.DATABASE_URL ??= 'postgres://export:export@localhost:5432/export'
process.env.SESSION_SECRET ??= 'x'.repeat(32)
process.env.APP_ENCRYPTION_KEY ??= 'y'.repeat(32)
process.env.DOCUMENT_PEPPER ??= 'p'.repeat(32)
process.env.ENABLE_DOCS = 'false'

async function main() {
  const { buildOpenApiDocument, createApp } = await import('../src/bootstrap')
  const app = await createApp(false)
  await app.init()
  mkdirSync('openapi', { recursive: true })
  writeFileSync('openapi/openapi.json', JSON.stringify(buildOpenApiDocument(app), null, 2) + '\n')
  await app.close()
  console.log('openapi/openapi.json generado')
}

void main()
