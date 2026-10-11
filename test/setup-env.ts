process.env.NODE_ENV = 'test'
process.env.DATABASE_URL = 'postgres://test:test@localhost:5432/test'
process.env.SESSION_SECRET = 'a'.repeat(32)
process.env.APP_ENCRYPTION_KEY = 'b'.repeat(32)
process.env.DOCUMENT_PEPPER = 'c'.repeat(32)
// Swagger UI usa @fastify/static, que Jest no resuelve; el contrato se prueba con buildOpenApiDocument.
process.env.ENABLE_DOCS = 'false'
