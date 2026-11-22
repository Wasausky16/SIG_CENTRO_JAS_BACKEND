import { loadEnv } from '../src/config/env'

const base = {
  DATABASE_URL: 'postgres://test:test@localhost:5432/test',
  SESSION_SECRET: 'a'.repeat(32),
  APP_ENCRYPTION_KEY: 'b'.repeat(32),
  DOCUMENT_PEPPER: 'c'.repeat(32)
}
const despliegue = {
  CORS_ORIGINS: 'https://app.ejemplo.pe, https://admin.ejemplo.pe',
  APP_PUBLIC_URL: 'https://api.ejemplo.pe',
  FRONTEND_URL: 'https://app.ejemplo.pe'
}

describe('URLs de despliegue en el entorno', () => {
  it('usa localhost en desarrollo y pruebas cuando no se definen', () => {
    for (const NODE_ENV of ['development', 'test'] as const) {
      const env = loadEnv({ ...base, NODE_ENV })
      expect(env.CORS_ORIGINS).toEqual(['http://localhost:4000'])
      expect(env.APP_PUBLIC_URL).toBe('http://localhost:4001')
      expect(env.FRONTEND_URL).toBe('http://localhost:4000')
    }
  })

  it('en producción no arranca si falta alguna URL de despliegue', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/CORS_ORIGINS.*APP_PUBLIC_URL.*FRONTEND_URL/s)
    for (const faltante of Object.keys(despliegue)) {
      const resto = Object.fromEntries(Object.entries(despliegue).filter(([clave]) => clave !== faltante))
      expect(() => loadEnv({ ...base, NODE_ENV: 'production', ...resto })).toThrow(new RegExp(`${faltante} es obligatoria`))
    }
  })

  it('en producción respeta los valores definidos y separa los orígenes', () => {
    const env = loadEnv({ ...base, NODE_ENV: 'production', ...despliegue })
    expect(env.CORS_ORIGINS).toEqual(['https://app.ejemplo.pe', 'https://admin.ejemplo.pe'])
    expect(env.APP_PUBLIC_URL).toBe('https://api.ejemplo.pe')
    expect(env.FRONTEND_URL).toBe('https://app.ejemplo.pe')
  })

  it('rechaza una URL mal formada también en desarrollo', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'development', APP_PUBLIC_URL: 'no-es-una-url' })).toThrow(/APP_PUBLIC_URL/)
  })
})

describe('variables del asistente de acuerdos (IA)', () => {
  it('trae valores seguros por defecto y no exige clave', () => {
    const env = loadEnv({ ...base, NODE_ENV: 'development' })
    expect(env.ANTHROPIC_API_KEY).toBeUndefined()
    expect(env).toMatchObject({ ASISTENTE_ACTIVO: true, ASISTENTE_MODELO: 'claude-opus-5-5',
      ASISTENTE_ESFUERZO: 'medium', ASISTENTE_MAX_CARACTERES: 12000, ASISTENTE_CUOTA_DIARIA: 20,
      ASISTENTE_TOPE_MENSUAL_USD: 5, ASISTENTE_MODELO_CHAT: 'claude-sonnet-5-5', ASISTENTE_CUOTA_CHAT_DIARIA: 60 })
  })

  it('acepta la clave vacía de la plantilla y lee los límites configurados', () => {
    expect(loadEnv({ ...base, ANTHROPIC_API_KEY: '' }).ANTHROPIC_API_KEY).toBe('')
    const env = loadEnv({ ...base, ASISTENTE_ACTIVO: 'false', ASISTENTE_CUOTA_DIARIA: '5',
      ASISTENTE_TOPE_MENSUAL_USD: '2.5', ASISTENTE_MAX_CARACTERES: '8000' })
    expect(env).toMatchObject({ ASISTENTE_ACTIVO: false, ASISTENTE_CUOTA_DIARIA: 5,
      ASISTENTE_TOPE_MENSUAL_USD: 2.5, ASISTENTE_MAX_CARACTERES: 8000 })
  })

  it('rechaza límites fuera de rango', () => {
    expect(() => loadEnv({ ...base, ASISTENTE_MAX_CARACTERES: '10' })).toThrow(/ASISTENTE_MAX_CARACTERES/)
    expect(() => loadEnv({ ...base, ASISTENTE_ESFUERZO: 'max' })).toThrow(/ASISTENTE_ESFUERZO/)
    expect(() => loadEnv({ ...base, ASISTENTE_ACTIVO: 'si' })).toThrow(/ASISTENTE_ACTIVO/)
    expect(() => loadEnv({ ...base, ASISTENTE_CUOTA_CHAT_DIARIA: '0' })).toThrow(/ASISTENTE_CUOTA_CHAT_DIARIA/)
    expect(loadEnv({ ...base, ASISTENTE_MODELO_CHAT: 'claude-haiku-5-5', ASISTENTE_CUOTA_CHAT_DIARIA: '10' }))
      .toMatchObject({ ASISTENTE_MODELO_CHAT: 'claude-haiku-5-5', ASISTENTE_CUOTA_CHAT_DIARIA: 10 })
  })
})
