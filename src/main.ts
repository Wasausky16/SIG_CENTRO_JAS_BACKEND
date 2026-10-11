import 'reflect-metadata'
import { createApp } from './bootstrap'
import { loadEnv } from './config/env'

// Desarrollo local: carga `.env` desde la carpeta de trabajo. En producción las variables las entrega la
// plataforma y el archivo no existe; las variables ya definidas en el entorno tienen prioridad sobre el archivo.
try {
  process.loadEnvFile()
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
}

async function main() {
  const env = loadEnv()
  const app = await createApp()
  await app.listen(env.PORT, '0.0.0.0')
}

void main()
