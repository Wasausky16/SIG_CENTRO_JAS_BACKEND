import { loadEnv } from '../src/config/env'

const base = {
  DATABASE_URL: 'postgres://test:test@localhost:5432/test',
  SESSION_SECRET: 'a'.repeat(32),
  APP_ENCRYPTION_KEY: 'b'.repeat(32),
  DOCUMENT_PEPPER: 'c'.repeat(32)
}

describe('pasarela opcional del asistente', () => {
  it('acepta token y dirección, y las plantillas vacías', () => {
    const env = loadEnv({ ...base, ANTHROPIC_AUTH_TOKEN: 'token-sintetico', ANTHROPIC_BASE_URL: 'https://pasarela.example.test' })
    expect(env).toMatchObject({ ANTHROPIC_AUTH_TOKEN: 'token-sintetico', ANTHROPIC_BASE_URL: 'https://pasarela.example.test' })
    expect(loadEnv({ ...base, ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_BASE_URL: '' }).ANTHROPIC_BASE_URL).toBe('')
    expect(loadEnv({ ...base }).ANTHROPIC_AUTH_TOKEN).toBeUndefined()
  })

  it('rechaza una dirección que no es una URL', () => {
    expect(() => loadEnv({ ...base, ANTHROPIC_BASE_URL: 'no-es-una-url' })).toThrow(/ANTHROPIC_BASE_URL/)
  })
})
