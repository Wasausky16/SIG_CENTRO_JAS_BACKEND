import { NestFactory } from '@nestjs/core'
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify'
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger'
import { cleanupOpenApiDoc } from 'nestjs-zod'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import { AppModule } from './app.module'
import { docsEnabled, loadEnv } from './config/env'
import { MAX_DOCUMENTO_BYTES } from './modules/archivos/domain/documento-asistencia'
import { MAX_FOTO_BYTES } from './modules/archivos/domain/foto'

export const API_PREFIX = 'api/v1'

export function buildOpenApiDocument(app: NestFastifyApplication) {
  const config = new DocumentBuilder()
    .setTitle('SIG Centro JAS — API')
    .setDescription('API del Sistema de Información Gerencial del Centro JAS Arequipa')
    .setVersion('0.1.0')
    .addCookieAuth('session')
    .build()
  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config))
}

// Configuración común a main.ts, a las pruebas y a la exportación de OpenAPI.
export async function configureApp(app: NestFastifyApplication) {
  const env = loadEnv()

  app.setGlobalPrefix(API_PREFIX, { exclude: ['health', 'health/ready'] })
  app.getHttpAdapter().getInstance().addContentTypeParser('multipart/form-data',
    { parseAs: 'buffer', bodyLimit: Math.max(MAX_FOTO_BYTES, MAX_DOCUMENTO_BYTES) + 4096 }, (_request, body, done) => done(null, body))
  app.enableShutdownHooks()

  // CSP desactivado para que Swagger UI funcione en /docs.
  await app.register(helmet, { contentSecurityPolicy: false })
  // Los tipos de @fastify/cookie y de Nest difieren en la versión de fastify; en ejecución son compatibles.
  await app.register(cookie as unknown as Parameters<typeof app.register>[0])
  // El hook debe registrarse antes del plugin para que este vea la cuota propia del login.
  app.getHttpAdapter().getInstance().addHook('onRoute', (route) => {
    if (route.method === 'POST' && route.url === `/${API_PREFIX}/auth/login`) {
      route.config = { ...route.config, rateLimit: { max: env.LOGIN_RATE_LIMIT_MAX, timeWindow: '1 minute' } }
    }
  })
  await app.register(rateLimit, { max: env.RATE_LIMIT_MAX, timeWindow: '1 minute' })
  app.enableCors({ origin: env.CORS_ORIGINS, credentials: true })

  if (docsEnabled(env)) {
    SwaggerModule.setup('docs', app, buildOpenApiDocument(app))
  }
  return env
}

export async function createApp(logger: false | ('log' | 'error' | 'warn')[] = ['log', 'error', 'warn']) {
  const app = await NestFactory.create<NestFastifyApplication>(AppModule,
    new FastifyAdapter({ trustProxy: loadEnv().TRUST_PROXY }), { logger })
  await configureApp(app)
  return app
}
