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
5. **Migraciones solo con `pnpm run db:generate`**; nunca DDL a mano ni triggers manuales. El esquema vive en `src/database/schema.ts`.
6. Métricas y agregados **en SQL**, no reduciendo arrays en memoria.
7. **Nunca fallar en silencio ni simular éxito** (una sincronización que falla se reporta como fallida).
8. **Datos personales** (nombre, DNI, teléfono, correo, fotos) tratados como reales: mínimo acceso, **nunca en git, tests, logs ni capturas**. Tests con datos sintéticos.
9. Variables de entorno solo vía `src/config/env.ts`; no usar `process.env` suelto. Cada variable nueva va en `.env.example` y en el README.
10. Archivos ≤ ~300 líneas. Sin `console.log` (usa el logger de Nest).

## Flujo de ramas
`main` (estable, solo recibe versiones) ← `dev` (integración) ← ramas de tarea: `feat/…`, `fix/…`, `refactor/…`, `test/…`,
`docs/…`, `chore/…`, `agent/<claude|codex|gemini>/<tarea>`. **Nunca commitear en `main` ni en `dev`**: GitHub no puede
impedirlo (plan gratuito), así que es regla de trabajo. Commits *Conventional Commits* en español.
`git checkout dev && git pull` antes de empezar.

- **Un PR por tema, hacia `dev`**, con `Closes #N` y CI en verde. Se fusiona con **merge commit** (no squash ni rebase):
  los commits de la rama quedan en el historial y se ve el avance. Squash y rebase están desactivados en el repo.
- **Cambios grandes (varios PR relacionados):** rama de épica `epic/<nombre>` creada desde `dev`. De ella salen las ramas de
  tarea y sus PR van **hacia la épica**; la épica se mantiene al día con `dev` y entra a `dev` en un solo PR cuando está
  completa. El avance se ve en una rama, no en PR sueltos.
- **Ramas de tarea:** cortas, desde `dev` o desde su épica, con el prefijo de su tipo (`feat/`, `fix/`, `refactor/`…).
  **Se conservan después de fusionar** (GitHub no las borra solo): son el registro visible del avance y se consultan en
  *Branches → All*. Lo que se borra al fusionar es el *worktree* local (`git worktree remove`), no la rama.
- **Épicas:** se conservan igual; solo se borra una rama que se abrió por error o sin ningún commit propio.
- **Versiones:** `dev → main` por PR (merge commit) cuando `dev` está estable. Cada fusión a `main` lleva una etiqueta
  `vMAYOR.MENOR.PARCHE` (SemVer; mientras no esté en producción, `v0.x`) y notas de release con
  `gh release create --generate-notes`. Los cambios de contrato con el backend o rupturas suben el MENOR (o MAYOR desde v1).
- **Hotfix:** rama `fix/…` desde `main`, PR a `main` y luego se lleva el mismo cambio a `dev`.

## Definición de hecho
1. `pnpm run lint`, `pnpm run typecheck`, `pnpm test` y `pnpm run build` pasan.
2. Cambio de esquema → migración generada y revisada.
3. Endpoint nuevo o cambiado → prueba de permisos (sin sesión 401, rol no permitido 403, permitido 2xx).
4. Todo bug corregido incluye una prueba de regresión.
5. Cambió el contrato → `pnpm run openapi:export` y se commitea `openapi/openapi.json`.
6. Si cambia lo descrito en `docs/` o el README, se actualiza en el mismo PR.
7. Un solo documento de arquitectura: no se crean más `.md` sin necesidad.

## Autenticación y permisos (ya implementados)
- **Todo endpoint exige sesión por defecto.** `@Public()` solo para rutas públicas (login, health).
- Restringe por rol con `@Roles('admin', 'presidenta', …)`. Sin `@Roles`, basta estar autenticado.
- Obtén el usuario con `@CurrentUser()` y la sesión con `@CurrentSessionId()` (en `modules/auth/presentation/http.ts`).
- Un usuario con `mustChangePassword` solo accede a rutas con `@AllowPendingPassword()`.
- No leas `role` de la cookie ni del cliente: el guardia lo carga de la BD en cada petición.
- Roles válidos: `admin`, `presidenta`, `secretaria`, `direccion`, `coordinador`, `voluntario`, `lectura` (`USER_ROLES`).

### Alcance por Estaca (obligatorio en todo módulo con datos por Estaca)
- Roles de **Centro** (`admin`, `presidenta`, `secretaria`, `direccion`) ven todas las Estacas; roles de **Estaca**
  (`coordinador`, `voluntario`, `lectura`) solo la suya. Un rol de Estaca sin Estaca asignada **no ve nada** (falla cerrado).
- El controlador recibe el alcance con `@CurrentScope()` (`StakeScope`) y lo pasa al caso de uso y al repositorio.
- **El filtro vive en el repositorio**, no en el controlador: `.where(and(stakeFilter(tabla.stakeId, scope), ...))`
  (`src/database/stake-scope.ts`; con `{ includeCenter: true }` también devuelve los datos del Centro, `stake_id` nulo).
- Para escrituras valida con `canWriteStake(scope, recurso.stakeId)` y lanza `AccessDeniedError` (→ 403).
  Datos del Centro (`stake_id` nulo) solo los escriben roles de Centro.
- Una prueba por módulo debe demostrar que un usuario de la Estaca A **no** lee ni escribe datos de la Estaca B.

## Cómo tomar una tarea (issues)
1. Cada tarea es un *issue* con: objetivo, archivos que **sí** puedes tocar, archivos que **no**, criterios de aceptación y comandos.
2. Lee **solo** `AGENTS.md`, el issue y los archivos que nombra; no explores el repo entero.
3. `git checkout dev && git pull && git checkout -b agent/<tu-nombre>/<tarea>`.
4. Implementa, corre `pnpm run lint && pnpm run typecheck && pnpm test`, y abre un PR hacia `dev` enlazando el issue (`Closes #N`).
5. Si el issue pide algo fuera de tu alcance o ves un problema de diseño, **detente y coméntalo en el issue**; no lo resuelvas por tu cuenta.
6. Nunca toques `.env`, secretos ni `main`/`dev`. No agregues dependencias sin que el issue lo diga.

## Reparto entre IAs
| Agente | Responsabilidad | Etiqueta de issue |
|---|---|---|
| **Claude Code** | Contratos, arquitectura, seguridad y auth, modelo de datos, integraciones, revisión y fusión | `agente:claude` |
| **Codex** | Módulos de negocio, endpoints, servicios, migraciones, importación/exportación, pruebas de API | `agente:codex` |
| **Gemini (Antigravity)** | Verificación contra el frontend y el navegador, pruebas de contrato, documentación de uso | `agente:gemini` |

Conflictos: quien es dueño de un archivo (ver issue) lo modifica; los demás piden el cambio en el issue.
