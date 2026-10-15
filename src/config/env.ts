import { z } from 'zod'

// Contrato de variables de entorno del backend. El arranque falla si falta o es inválida una requerida.
const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:4000')
    .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean)),
  APP_PUBLIC_URL: z.url().default('http://localhost:4001'),
  ENABLE_DOCS: booleanFromString.optional(),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  TRUST_PROXY: booleanFromString.default(false),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  APP_ENCRYPTION_KEY: z.string().min(32, 'APP_ENCRYPTION_KEY debe tener al menos 32 caracteres'),
  DOCUMENT_PEPPER: z.string().min(32, 'DOCUMENT_PEPPER debe tener al menos 32 caracteres'),
  ARCHIVOS_DIR: z.string().min(1).default('.local/archivos'),

  TRELLO_API_KEY: z.string().optional(),
  TRELLO_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // URL registrada en Google Cloud para el retorno OAuth; por defecto, el callback de esta API.
  GOOGLE_REDIRECT_URI: z.url().optional(),
  // Dónde vuelve el navegador tras autorizar en Google.
  FRONTEND_URL: z.url().default('http://localhost:4000')
})

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n')
    throw new Error(`Variables de entorno inválidas:\n${problems}\nRevisa .env.example`)
  }
  return parsed.data
}

// Los docs (Swagger) se activan por defecto fuera de producción.
export function docsEnabled(env: Env): boolean {
  return env.ENABLE_DOCS ?? env.NODE_ENV !== 'production'
}
