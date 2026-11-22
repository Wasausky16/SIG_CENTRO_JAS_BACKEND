import { z } from 'zod'

// Contrato de variables de entorno del backend. El arranque falla si falta o es inválida una requerida.
const booleanFromString = z
  .enum(['true', 'false'])
  .transform((value) => value === 'true')

// URLs que dependen del despliegue: en producción son obligatorias; en desarrollo y pruebas se usa localhost.
const URLS_DESARROLLO = {
  CORS_ORIGINS: 'http://localhost:4000',
  APP_PUBLIC_URL: 'http://localhost:4001',
  FRONTEND_URL: 'http://localhost:4000'
} as const

const origenes = (value: string) => value.split(',').map((origin) => origin.trim()).filter(Boolean)

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  CORS_ORIGINS: z.string().optional(),
  APP_PUBLIC_URL: z.url().optional(),
  ENABLE_DOCS: booleanFromString.optional(),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(120),
  LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
  TRUST_PROXY: booleanFromString.default(false),

  DATABASE_URL: z.string().min(1, 'DATABASE_URL es obligatoria'),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET debe tener al menos 32 caracteres'),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(8),
  APP_ENCRYPTION_KEY: z.string().min(32, 'APP_ENCRYPTION_KEY debe tener al menos 32 caracteres'),
  DOCUMENT_PEPPER: z.string().min(32, 'DOCUMENT_PEPPER debe tener al menos 32 caracteres'),
  // `disco` guarda en ARCHIVOS_DIR (desarrollo o servidor con disco persistente); `postgres` guarda en la base de datos.
  ARCHIVOS_ALMACEN: z.enum(['disco', 'postgres']).default('disco'),
  ARCHIVOS_DIR: z.string().min(1).default('.local/archivos'),

  TRELLO_API_KEY: z.string().optional(),
  TRELLO_TOKEN: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  // URL registrada en Google Cloud para el retorno OAuth; por defecto, el callback de esta API.
  GOOGLE_REDIRECT_URI: z.url().optional(),
  // Dónde vuelve el navegador tras autorizar en Google.
  FRONTEND_URL: z.url().optional(),

  // Asistente de acuerdos (IA). Sin clave el asistente queda apagado y el resto del sistema no se afecta.
  ANTHROPIC_API_KEY: z.string().optional(),
  // Opcional: pasarela compatible con Anthropic (token Bearer + dirección propia). SOLO para pruebas con datos sintéticos:
  // una pasarela de terceros ve todo lo que se le envía.
  ANTHROPIC_AUTH_TOKEN: z.string().optional(),
  ANTHROPIC_BASE_URL: z.union([z.literal(''), z.url()]).optional(),
  // Interruptor de emergencia: `false` apaga el asistente aunque haya clave.
  ASISTENTE_ACTIVO: booleanFromString.default(true),
  ASISTENTE_MODELO: z.string().trim().min(1).default('claude-opus-5-5'),
  ASISTENTE_ESFUERZO: z.enum(['low', 'medium', 'high']).default('medium'),
  // Tope de la minuta que se envía al modelo (caracteres); acota el costo de cada análisis.
  ASISTENTE_MAX_CARACTERES: z.coerce.number().int().min(500).max(50000).default(12000),
  // Análisis permitidos por usuario y por día.
  ASISTENTE_CUOTA_DIARIA: z.coerce.number().int().min(1).max(500).default(20),
  // Tope de gasto estimado por mes (USD): al alcanzarlo el asistente se detiene hasta el mes siguiente.
  ASISTENTE_TOPE_MENSUAL_USD: z.coerce.number().min(0).default(5),
  // Modelo del chat (Jasito): preguntas cortas con contexto ya recuperado, no necesitan el modelo más caro.
  ASISTENTE_MODELO_CHAT: z.string().trim().min(1).default('claude-sonnet-5-5'),
  // Mensajes de chat con IA permitidos por usuario y por día; al agotarse Jasito responde en modo básico (sin IA).
  ASISTENTE_CUOTA_CHAT_DIARIA: z.coerce.number().int().min(1).max(1000).default(60)
})
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return
    for (const clave of Object.keys(URLS_DESARROLLO) as (keyof typeof URLS_DESARROLLO)[]) {
      if (!env[clave]) ctx.addIssue({ code: 'custom', path: [clave], message: `${clave} es obligatoria en producción` })
    }
  })
  .transform((env) => ({
    ...env,
    CORS_ORIGINS: origenes(env.CORS_ORIGINS ?? URLS_DESARROLLO.CORS_ORIGINS),
    APP_PUBLIC_URL: env.APP_PUBLIC_URL ?? URLS_DESARROLLO.APP_PUBLIC_URL,
    FRONTEND_URL: env.FRONTEND_URL ?? URLS_DESARROLLO.FRONTEND_URL
  }))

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
