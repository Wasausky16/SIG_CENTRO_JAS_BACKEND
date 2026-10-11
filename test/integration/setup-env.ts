process.env.NODE_ENV = 'test'
process.env.SESSION_SECRET = 'a'.repeat(32)
process.env.APP_ENCRYPTION_KEY = 'b'.repeat(32)
process.env.DOCUMENT_PEPPER = 'c'.repeat(32)
process.env.ENABLE_DOCS = 'false'
