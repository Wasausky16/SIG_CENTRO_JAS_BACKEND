# SIG CENTRO JAS — Backend

API del **Sistema de Información Gerencial (SIG)** del Centro JAS Arequipa
(JAS = Jóvenes Adultos Solteros). Gestiona participantes, actividades, asistencia, finanzas,
proveedores, reuniones y acuerdos, y se integra con Trello y Google Calendar.

> Este repositorio es **solo el backend**. La interfaz web vive en
> [`SIG_CENTRO_JAS_FRONTEND`](https://github.com/fransvargas/SIG_CENTRO_JAS_FRONTEND).
> Se comunican únicamente por HTTP usando el contrato OpenAPI de este repo.

## Tecnologías

| Pieza | Tecnología | Para qué sirve |
|---|---|---|
| Lenguaje | TypeScript | Código tipado, menos errores |
| Framework | **NestJS 11** (sobre Fastify) | Organiza el código en módulos independientes |
| Base de datos | **PostgreSQL 16** (SQL relacional) | Guarda los datos con integridad y consultas de reportes |
| Acceso a datos | **Drizzle ORM** + drizzle-kit | Tablas y migraciones versionadas |
| Validación | **zod** (+ nestjs-zod) | Valida entradas y genera la documentación de la API |
| Documentación | **OpenAPI / Swagger UI** | Ver y probar los endpoints en el navegador |
| Seguridad | helmet, rate-limit, CORS por lista | Cabeceras seguras y límite de peticiones (OWASP) |
| Pruebas | Jest | Casos de uso y API |
| CI | GitHub Actions | Lint, tipos, pruebas, build y contrato |

## Requisitos

- Node.js 22 o superior
- Docker Desktop (para PostgreSQL local)

## Inicio rápido

```bash
git clone https://github.com/fransvargas/SIG_CENTRO_JAS_BACKEND.git
cd SIG_CENTRO_JAS_BACKEND
git checkout dev

cp .env.example .env          # y completa los secretos (ver tabla abajo)
npm install
docker compose up -d db       # PostgreSQL en el puerto 5433
npm run db:migrate            # crea las tablas
npm run start:dev             # API en http://localhost:4001
```

Comprueba que funciona:

| URL | Qué es |
|---|---|
| http://localhost:4001/health | El servicio está vivo |
| http://localhost:4001/health/ready | Servicio + base de datos responden |
| http://localhost:4001/docs | **Swagger UI**: todos los endpoints, probables desde el navegador |

## Variables de entorno

Se definen en `.env` (copia de `.env.example`). Al arrancar, el backend **valida** todas y no inicia
si falta una obligatoria (ver `src/config/env.ts`).

| Variable | Obligatoria | Descripción |
|---|---|---|
| `DATABASE_URL` | Sí | Conexión a PostgreSQL |
| `SESSION_SECRET` | Sí | Firma de sesiones (mín. 32 caracteres) |
| `APP_ENCRYPTION_KEY` | Sí | Cifrado de credenciales y datos sensibles (mín. 32 caracteres) |
| `PORT` | No (4001) | Puerto de la API |
| `CORS_ORIGINS` | No | Orígenes del frontend permitidos, separados por coma |
| `APP_PUBLIC_URL` | No | URL pública de esta API (redirect de OAuth) |
| `ENABLE_DOCS` | No | Swagger UI; por defecto activo salvo en producción |
| `RATE_LIMIT_MAX` | No (120) | Peticiones por minuto por IP |
| `TRELLO_API_KEY`, `TRELLO_TOKEN` | No | Integración con Trello |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | No | Integración con Google Calendar |

**Los secretos nunca se suben a git** (`.env` está ignorado). Genera uno con `openssl rand -base64 48`.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run start:dev` | API en modo desarrollo con recarga |
| `npm run build` / `npm start` | Compila y ejecuta la versión de producción |
| `npm run lint` | Revisa el estilo del código |
| `npm run typecheck` | Revisa los tipos |
| `npm test` | Ejecuta las pruebas |
| `npm run db:generate` | Genera una migración a partir de `src/database/schema.ts` |
| `npm run db:migrate` | Aplica las migraciones |
| `npm run openapi:export` | Escribe el contrato en `openapi/openapi.json` (lo usa el frontend) |

## Estructura

```
src/
  main.ts, bootstrap.ts     arranque y configuración global
  app.module.ts             lista de módulos (aquí se registra uno nuevo)
  config/                   variables de entorno validadas
  common/                   piezas compartidas (errores, guardias)
  database/                 schema Drizzle y conexión
  modules/
    health/                 estado del servicio
    estacas/                módulo de referencia (copiar para uno nuevo)
      domain/               reglas del negocio puras
      application/          casos de uso + puertos (interfaces)
      infrastructure/       adaptadores (base de datos, Trello, etc.)
      presentation/         controladores HTTP y DTOs
drizzle/                    migraciones generadas
openapi/openapi.json        contrato de la API
test/                       pruebas
docs/ARQUITECTURA.md        la arquitectura explicada en simple
```

La arquitectura completa, cómo agregar un módulo y cómo escalar está en
[`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## Flujo de ramas

```
main   ← producción: solo recibe versiones estables desde dev (y se etiqueta vX.Y.Z)
 └─ dev ← integración: aquí se junta todo el trabajo
     ├─ feat/<modulo>-<descripcion>     funcionalidad nueva
     ├─ fix/<descripcion>               corrección de errores
     ├─ refactor/…  test/…  docs/…  chore/…
     └─ agent/<claude|codex|gemini>/<tarea>   trabajo de un agente de IA
```

Reglas:

1. **Nadie trabaja directo en `main` ni en `dev`.** Siempre una rama nueva desde `dev`.
2. Una rama = una tarea pequeña. Se abre un **Pull Request hacia `dev`**.
3. El PR debe pasar el CI (lint, tipos, pruebas, build) antes de fusionarse (*squash*).
4. Cada corrección de bug lleva su prueba de regresión.
5. Cuando `dev` está estable, se hace un PR `dev → main` y se etiqueta la versión.
6. Commits en formato *Conventional Commits*: `feat(asistencia): …`, `fix(auth): …`, `docs: …`.
7. Antes de empezar: `git checkout dev && git pull`.

## Cómo conectar el frontend

1. El frontend apunta a esta API con su variable `NUXT_PUBLIC_API_BASE_URL`.
2. Esta API acepta al frontend con `CORS_ORIGINS`.
3. El contrato es `openapi/openapi.json`: el frontend genera de él su cliente tipado, así un cambio de
   contrato rompe el *typecheck* del frontend y no llega a producción.

## Estado y próximos pasos

- [x] Esqueleto: módulos, validación de entorno, OpenAPI, seguridad base, CI
- [ ] Autenticación y roles (reemplaza la guardia que hoy responde 401)
- [ ] Migrar módulos desde el sistema actual: usuarios, participantes, actividades, asistencia, finanzas…
- [ ] Entidad Estaca y alcance de permisos por Estaca
- [ ] Integraciones (Trello, Google Calendar) detrás de puertos
- [ ] Controles de privacidad (Ley 29733 dentro del marco OWASP): cifrado de DNI, enmascarado por rol, ARCO
