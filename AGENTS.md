# AGENTS.md — Guía única para IAs en el backend

Aplica a Claude Code, Codex, Antigravity/Gemini, Cursor, etc. Es el **único** archivo de instrucciones.
Lee primero `README.md` y `docs/ARQUITECTURA.md`.

## Qué es
Backend de **SIG Centro JAS** (Sistema de Información Gerencial, Centro JAS Arequipa; JAS = Jóvenes Adultos Solteros).
NestJS 11 + Fastify + PostgreSQL 16 + Drizzle + zod. Todo el negocio y los comentarios en **español**.
El frontend es otro repo (`SIG_CENTRO_JAS_FRONTEND`): solo se habla por HTTP con `openapi/openapi.json`.

## Reglas de oro
1. **Un módulo = una carpeta** en `src/modules/<modulo>` con `domain / application / infrastructure / presentation`.
   Copia `estacas` como plantilla. No importes de un módulo a otro; si hace falta, define un puerto.
2. El **dominio no importa** NestJS, Drizzle ni HTTP. Las integraciones (Trello, Google, WhatsApp) van **detrás de un puerto**.
3. **Autorización siempre en el servidor.** Todo endpoint de negocio lleva guardia; nunca devolver éxito sin verificar.
4. **zod en toda entrada** (body, query, params). El DTO se crea con `createZodDto`.
5. **Migraciones solo con `npm run db:generate`**; nunca DDL a mano ni triggers manuales. El esquema vive en `src/database/schema.ts`.
6. Métricas y agregados **en SQL**, no reduciendo arrays en memoria.
7. **Nunca fallar en silencio ni simular éxito** (una sincronización que falla se reporta como fallida).
8. **Datos personales** (nombre, DNI, teléfono, correo, fotos) tratados como reales: mínimo acceso, **nunca en git, tests, logs ni capturas**. Tests con datos sintéticos.
9. Variables de entorno solo vía `src/config/env.ts`; no usar `process.env` suelto. Cada variable nueva va en `.env.example` y en el README.
10. Archivos ≤ ~300 líneas. Sin `console.log` (usa el logger de Nest).

## Flujo de ramas
`main` (producción) ← `dev` (integración) ← ramas de tarea: `feat/…`, `fix/…`, `refactor/…`, `test/…`, `docs/…`, `chore/…`,
`agent/<claude|codex|gemini>/<tarea>`. **Nunca commitear en `main` ni en `dev`.** PR hacia `dev`, CI en verde, squash.
Commits *Conventional Commits* en español. `git checkout dev && git pull` antes de empezar.

## Definición de hecho
1. `npm run lint`, `npm run typecheck`, `npm test` y `npm run build` pasan.
2. Cambio de esquema → migración generada y revisada.
3. Endpoint nuevo o cambiado → prueba de permisos (sin sesión 401, rol no permitido 403, permitido 2xx).
4. Todo bug corregido incluye una prueba de regresión.
5. Cambió el contrato → `npm run openapi:export` y se commitea `openapi/openapi.json`.
6. Si cambia lo descrito en `docs/` o el README, se actualiza en el mismo PR.
7. Un solo documento de arquitectura: no se crean más `.md` sin necesidad.

## Reparto entre IAs
| Agente | Responsabilidad |
|---|---|
| **Claude Code** | Contratos y arquitectura, autenticación/roles, modelo de datos, integraciones, revisión y fusión |
| **Codex** | Módulos, endpoints, servicios, migraciones, importaciones/exportaciones, pruebas de API |
| **Gemini (Antigravity)** | Verificación contra el frontend, pruebas de contrato en navegador, documentación de uso |
