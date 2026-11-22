<div align="center">

<img src="docs/assets/banner.png" alt="SIG JAS — Sistema de Información Gerencial del Centro JAS Arequipa" width="100%">

# SIG CENTRO JAS · Backend

**API REST del Sistema de Información Gerencial del Centro JAS Arequipa.**
Planes, asistencia, presupuesto y acuerdos directivos en un solo lugar, con seguridad por diseño.

[![CI](https://github.com/fransvargas/SIG_CENTRO_JAS_BACKEND/actions/workflows/ci.yml/badge.svg?branch=dev)](https://github.com/fransvargas/SIG_CENTRO_JAS_BACKEND/actions/workflows/ci.yml)
![Node](https://img.shields.io/badge/node-%E2%89%A522-5FA04E?logo=node.js&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-11-E0234E?logo=nestjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![OpenAPI](https://img.shields.io/badge/OpenAPI-3-6BA539?logo=openapiinitiative&logoColor=white)
![Licencia](https://img.shields.io/badge/licencia-propietaria-lightgrey)

[Inicio rápido](#-inicio-rápido) ·
[API](#-api) ·
[Arquitectura](#-arquitectura) ·
[Seguridad](#-seguridad) ·
[Contribuir](#-flujo-de-trabajo) ·
[Frontend](https://github.com/fransvargas/SIG_CENTRO_JAS_FRONTEND)

</div>

---

## Tabla de contenidos

- [Qué es](#-qué-es)
- [Estado del proyecto](#-estado-del-proyecto)
- [Arquitectura](#-arquitectura)
- [Tecnologías](#-tecnologías)
- [Inicio rápido](#-inicio-rápido)
- [API](#-api)
- [Configuración](#-configuración)
- [Asistente de acuerdos (IA)](#-asistente-de-acuerdos-ia)
- [Seguridad](#-seguridad)
- [Estructura del proyecto](#-estructura-del-proyecto)
- [Pruebas y calidad](#-pruebas-y-calidad)
- [Flujo de trabajo](#-flujo-de-trabajo)
- [Trabajo con agentes de IA](#-trabajo-con-agentes-de-ia)
- [Hoja de ruta](#-hoja-de-ruta)

## 📌 Qué es

El Centro JAS Arequipa coordina a cerca de **871 voluntarios en 7 Estacas**. Este backend es el
núcleo del sistema que les permite planificar actividades, registrar asistencia, controlar el
presupuesto en soles y dar seguimiento a los acuerdos de las reuniones directivas.

Es una **API REST** independiente: la interfaz web ([`SIG_CENTRO_JAS_FRONTEND`](https://github.com/fransvargas/SIG_CENTRO_JAS_FRONTEND))
y cualquier cliente futuro (móvil, BI, webhooks) la consumen por HTTP usando un contrato OpenAPI.

**Principios**

| | |
|---|---|
| **Modular** | Cada módulo es una carpeta autocontenida; agregar uno no obliga a tocar los demás. |
| **Seguro por defecto** | Todo endpoint exige sesión salvo que se marque público explícitamente. |
| **Contrato primero** | El OpenAPI se genera del código y es la única fuente de verdad del frontend. |
| **Datos personales protegidos** | Pensado para la Ley 29733 dentro del marco OWASP. |

## 🚦 Estado del proyecto

| Módulo | Estado | Notas |
|---|---|---|
| Esqueleto, configuración validada, CI | ✅ Listo | Variables validadas al arrancar |
| Autenticación y sesiones | ✅ Listo | Cookie HttpOnly, bloqueo anti fuerza bruta |
| Autorización por roles (RBAC) | ✅ Listo | 7 roles, guardias globales |
| Estacas | ✅ Listo | Alta, consulta, edición y desactivación lógica |
| Barrios y catálogos | ✅ Listo | Gestión territorial y listas editables |
| Personas y perfiles | ✅ Listo | Padrón único sin DNI (solo la Presidencia lo tiene, protegido), aviso de duplicados, búsqueda y alcance por Estaca |
| Actividades | ✅ Listo | Asignaciones, checklist, estados y presupuesto derivado |
| Usuarios (CRUD) | ✅ Listo | Con reglas anti escalada de privilegios |
| Participantes y asistencia | ✅ Asistencia lista | Solo participantes (no voluntarios ni directiva); confirmados y asistencia real por sesión, historial, listados como los PDF e instantáneas agregadas; migración de datos pendiente |
| Finanzas y proveedores | ✅ Listo | Transacciones, resumen SQL, CSV y cotizaciones |
| Reuniones, acuerdos y tareas | ✅ Listo | Reuniones solo del comité (asistentes, quien preside y responsables de acuerdos son de la Presidencia); alcance por Estaca; Trello sin configurar informa `fallida` |
| Integraciones (Trello, Google Calendar) | 🔜 Planificado | Detrás de puertos |
| Asistente de acuerdos (IA) | ✅ Listo | Analiza las notas de la reunión con Claude y propone acuerdos (borrador que la persona confirma); seguimiento semanal por fechas; cuota y tope de gasto; evaluación con casos sintéticos. Envío automático por correo o WhatsApp pendiente |
| Auditoría persistente | ✅ Listo | Eventos de autenticación, personas y usuarios; consulta para admin y presidenta |
| Derechos ARCO y consentimiento | ✅ Listo | Registro histórico, solicitudes con plazo, alcance por Estaca y auditoría |

## 🏛 Arquitectura

El backend es un **monolito modular**: una sola aplicación desplegable, organizada en módulos
aislados. Cada módulo sigue una arquitectura hexagonal pragmática.

```mermaid
flowchart LR
    U([Navegador]) --> F[Frontend<br/>Nuxt]
    F -- "HTTP · cookie de sesión" --> A

    subgraph A [Backend · NestJS]
        direction TB
        G[Guardias globales<br/>origen → sesión → rol]
        M1[auth]
        M2[estacas]
        M3[…nuevos módulos]
        G --> M1 & M2 & M3
    end

    A --> DB[(PostgreSQL 16)]
    A -. "puertos" .-> T[Trello]
    A -. "puertos" .-> C[Google Calendar]
```

**Dentro de cada módulo** las dependencias apuntan hacia el dominio:

```mermaid
flowchart LR
    P[presentation<br/>controladores · DTOs] --> AP[application<br/>casos de uso]
    AP --> D[domain<br/>reglas del negocio]
    AP -- puerto --> I[infrastructure<br/>Drizzle · bcrypt · Trello]
```

Más detalle y la guía para agregar un módulo: [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md).

## 🧰 Tecnologías

| Capa | Tecnología | Por qué |
|---|---|---|
| Lenguaje | TypeScript | Tipos de punta a punta |
| Framework | NestJS 11 + Fastify | Módulos, inyección de dependencias, rendimiento |
| Base de datos | PostgreSQL 16 (**SQL**) | Datos relacionados, integridad y reportes |
| Acceso a datos | Drizzle ORM + drizzle-kit | Esquema y migraciones versionadas, SQL tipado |
| Validación | zod + nestjs-zod | Una sola definición para validar y documentar |
| Documentación | OpenAPI + Swagger UI | Endpoints visibles y probables |
| Seguridad | bcryptjs, helmet, rate-limit, CORS | OWASP |
| Pruebas | Jest | Casos de uso y flujo HTTP |
| CI | GitHub Actions | Lint, tipos, pruebas, build, contrato |

## 🚀 Inicio rápido

**Requisitos:** Node.js ≥ 22, **pnpm** (`corepack enable` activa la versión fijada en `packageManager`) y Docker Desktop. Este repo usa solo pnpm.

```bash
git clone https://github.com/fransvargas/SIG_CENTRO_JAS_BACKEND.git
cd SIG_CENTRO_JAS_BACKEND
git checkout dev

cp .env.example .env              # completa SESSION_SECRET y APP_ENCRYPTION_KEY
pnpm install
docker compose up -d db           # PostgreSQL en el puerto 5433
pnpm run db:migrate                # crea las tablas
pnpm run auth:create-admin --email tu@correo.pe --name "Tu Nombre"
pnpm run start:dev                 # http://localhost:4001
```

El último comando de creación imprime una **contraseña temporal una sola vez**; al primer ingreso
el sistema obliga a cambiarla.

Comprueba que todo responde:

| URL | Qué es |
|---|---|
| <http://localhost:4001/health> | El servicio está vivo |
| <http://localhost:4001/health/ready> | Servicio y base de datos responden |
| <http://localhost:4001/docs> | **Swagger UI**: todos los endpoints, probables desde el navegador |

> Genera secretos seguros con `openssl rand -base64 48`.

## 🔌 API

Todos los endpoints de negocio cuelgan de `/api/v1`. El contrato completo está en
[`openapi/openapi.json`](openapi/openapi.json) y en `/docs`.

| Método | Ruta | Acceso | Descripción |
|---|---|---|---|
| `GET` | `/health` | Público | Servicio vivo |
| `GET` | `/health/ready` | Público | Servicio + base de datos |
| `POST` | `/api/v1/auth/login` | Público | Inicia sesión (cookie HttpOnly) |
| `POST` | `/api/v1/usuarios/:id/restablecer-password` | `admin` | Entrega una clave temporal una vez, fuerza el cambio y revoca sesiones |
| `POST` | `/api/v1/auth/logout` | Sesión | Cierra y revoca la sesión |
| `GET` | `/api/v1/auth/me` | Sesión | Usuario actual |
| `POST` | `/api/v1/auth/change-password` | Sesión | Cambia la contraseña y cierra las demás sesiones |
| `GET` | `/api/v1/estacas` | `admin`, `presidenta` | Lista las Estacas activas |
| `POST` | `/api/v1/estacas` | `admin`, `presidenta` | Crea una Estaca |
| `GET` | `/api/v1/estacas/:id` | `admin`, `presidenta` | Consulta una Estaca |
| `PATCH` | `/api/v1/estacas/:id` | `admin`, `presidenta` | Edita una Estaca |
| `POST` | `/api/v1/estacas/:id/desactivar` | `admin`, `presidenta` | Desactiva una Estaca |
| `GET` | `/api/v1/barrios?estacaId=` | `admin`, `presidenta` | Lista barrios activos |
| `POST` | `/api/v1/barrios` | `admin`, `presidenta` | Crea un barrio |
| `PATCH` | `/api/v1/barrios/:id` | `admin`, `presidenta` | Edita un barrio |
| `POST` | `/api/v1/barrios/:id/desactivar` | `admin`, `presidenta` | Desactiva un barrio |
| `GET` | `/api/v1/catalogos?tipo=` | Sesión | Lista elementos de catálogo activos |
| `POST` | `/api/v1/catalogos` | `admin`, `presidenta` | Crea un elemento de catálogo |
| `PATCH` | `/api/v1/catalogos/:id` | `admin`, `presidenta` | Edita un elemento de catálogo |
| `GET` | `/api/v1/personas?q=&estacaId=&barrioId=&perfil=&activo=&page=&limit=` | Sesión; voluntario solo ficha propia | Busca y pagina personas; el DNI (solo de la Presidencia) siempre enmascarado |
| `GET` | `/api/v1/personas/:id` | Sesión; voluntario solo ficha propia | Consulta una persona y sus perfiles |
| `POST`, `GET`, `DELETE` | `/api/v1/personas/:id/foto` | Lectura: editores y voluntario de su ficha; escritura: editores con alcance de Estaca | Sube multipart (campo `foto`, JPEG/PNG/WebP hasta 2 MB), entrega bytes privados o elimina la foto |
| `POST` | `/api/v1/personas/:id/revelar-documento` | `admin`, `presidenta` | Revela el DNI completo (solo existe para la Presidencia) con motivo obligatorio, auditoría persistente y límite de 30 por usuario/hora |
| `POST` | `/api/v1/personas` | Roles de edición | Crea una persona |
| `PATCH` | `/api/v1/personas/:id` | Roles de edición | Edita una persona |
| `POST` | `/api/v1/personas/:id/desactivar` | Roles de edición | Desactiva una persona |
| `PUT` | `/api/v1/personas/:id/perfil-participante` | Roles de edición | Guarda perfil participante |
| `DELETE` | `/api/v1/personas/:id/perfil-participante` | Roles de edición | Quita perfil participante |
| `PUT` | `/api/v1/personas/:id/perfil-voluntario` | Roles de edición | Guarda perfil voluntario |
| `GET` | `/api/v1/comite` · `POST` `/api/v1/comite` | Sesión · `admin`, `presidenta` | Los cargos del comité se asignan **solo** por el comité (valida cargo, territorio, fechas y exclusividad); la ficha de la persona los lista |
| `GET` | `/api/v1/auditoria?actorId=&accion=&entidad=&desde=&hasta=&page=&limit=` | `admin`, `presidenta` | Consulta paginada de eventos de auditoría (máx. 100) |
| `GET` | `/api/v1/actividades?estacaId=&estado=&desde=&hasta=&page=&limit=` | Sesión | Lista actividades visibles y su presupuesto |
| `GET` | `/api/v1/actividades/:id` | Sesión | Consulta actividad, asignaciones y checklist |
| `POST` | `/api/v1/actividades` | Roles de edición | Crea actividad con código generado |
| `PATCH` | `/api/v1/actividades/:id` | Roles de edición | Edita actividad |
| `DELETE` | `/api/v1/actividades/:id` | Roles de edición | Elimina una actividad planificada |
| `PUT` | `/api/v1/actividades/:id/asignaciones` | Roles de edición | Reemplaza personas asignadas |
| `PUT` | `/api/v1/actividades/:id/checklist` | Roles de edición | Reemplaza el checklist |
| `POST` | `/api/v1/actividades/:id/estado` | Roles de edición | Cambia el estado según las transiciones permitidas |
| `PUT` | `/api/v1/actividades/:id/sesiones/:fecha/asistencia` | Roles de edición | Reemplaza los registros de una sesión; solo personas con perfil de participante y marca quién confirmó |
| `GET` | `/api/v1/actividades/:id/sesiones/:fecha/asistencia` | Centro, coordinador y lectura | Consulta la sesión |
| `GET` | `/api/v1/actividades/:id/sesiones/:fecha/listado?tipo=confirmados\|asistencia` | Roles de edición | Listado Confirmaron / Asistencia real con nombre, celular, fecha de nacimiento, miembro, edad, Estaca y barrio |
| `POST` | `/api/v1/actividades/:id/sesiones/:fecha/reporte` | Roles de edición | Guarda una instantánea agregada por barrio |
| `GET` | `/api/v1/reportes-asistencia` | Centro, coordinador y lectura | Lista reportes visibles |
| `GET` | `/api/v1/personas/:id/asistencia` | Sesión; voluntario solo su historial | Historial y conteo de asistencia |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/v1/finanzas/transacciones[/:id]` | Centro escribe; coordinador lee su Estaca | Consulta y gestiona movimientos en soles |
| `GET` | `/api/v1/finanzas/resumen?estacaId=&desde=&hasta=` | Centro; coordinador su Estaca | Ingresos, egresos, balance y costo por asistente |
| `GET` | `/api/v1/finanzas/exportar.csv` | Centro; coordinador su Estaca | Exporta movimientos visibles sin datos personales |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/v1/proveedores[/:id]` | Roles de Centro | Consulta y gestiona proveedores |
| `PUT` | `/api/v1/proveedores/:id/cotizaciones` | Roles de Centro | Reemplaza cotizaciones |
| `GET`, `POST` | `/api/v1/reuniones` | Sesión para leer; roles de edición para crear | Lista o crea reuniones |
| `GET`, `PATCH`, `DELETE` | `/api/v1/reuniones/:id` | Sesión para leer; roles de edición para escribir | Consulta, edita o elimina una reunión |
| `PUT` | `/api/v1/reuniones/:id/asistentes` | Roles de edición | Reemplaza asistentes; solo integrantes de la Presidencia |
| `GET`, `POST` | `/api/v1/reuniones/:id/acuerdos` | Sesión para leer; roles de edición para crear | Lista o crea acuerdos con responsable de la Presidencia |
| `PATCH` | `/api/v1/reuniones/:id/acuerdos/:acuerdoId` | Roles de edición | Edita un acuerdo |
| `POST` | `/api/v1/reuniones/:id/acuerdos/:acuerdoId/crear-tarea` | Roles de edición | Crea una tarea vinculada, una sola vez |
| `GET`, `POST` | `/api/v1/tareas` | Sesión para leer; roles de edición para crear | Lista o crea tareas |
| `GET`, `PATCH`, `DELETE` | `/api/v1/tareas/:id` | Sesión para leer; roles de edición para escribir | Consulta, edita o elimina una tarea |
| `POST` | `/api/v1/tareas/:id/sincronizar` | Roles de edición | Intenta sincronizar y devuelve el estado real |
| `GET` | `/api/v1/asistente/estado` | Roles de edición | Si el asistente está disponible y cuánta cuota le queda hoy al usuario |
| `POST` | `/api/v1/asistente/reuniones/:id/analizar` | Roles de edición | Analiza las notas (texto plano) y devuelve un borrador de acuerdos; no crea nada. `503` sin clave o con tope alcanzado, `429` cuota diaria, `502` fallo del servicio de IA |
| `POST` | `/api/v1/asistente/ejecuciones/:id/revision` | Roles de edición | Registra cuántas propuestas aceptó, editó o descartó quien hizo el análisis |
| `POST` | `/api/v1/asistente/chat` | Roles de edición | Pregunta a Jasito (`mensaje` + `historial`). Responde con IA y, si no se puede (apagado, cuota, tope, fallo), en modo básico con `200`; nunca modifica datos |
| `GET` | `/api/v1/asistente/seguimiento` | Roles de edición | Recordatorios de acuerdos abiertos (vencido, hoy, pronto, pendiente) y cumplimiento por reunión, según el alcance de Estaca |
| `GET`, `POST` | `/api/v1/privacidad/personas/:personaId/consentimientos` | Centro gestiona; coordinador lee su Estaca | Consulta y registra consentimiento por finalidad, versión y canal |
| `POST` | `/api/v1/privacidad/consentimientos/:id/revocar` | `admin`, `presidenta` | Revoca sin borrar el historial |
| `GET` | `/api/v1/privacidad/solicitudes[/:id]` | Centro; coordinador solo su Estaca | Consulta solicitudes y plazos |
| `POST` | `/api/v1/privacidad/personas/:personaId/solicitudes` | `admin`, `presidenta` | Registra solicitud ARCO |
| `POST` | `/api/v1/privacidad/solicitudes/:id/asignar` | `admin`, `presidenta` | Asigna responsable y pasa a en proceso |
| `POST` | `/api/v1/privacidad/solicitudes/:id/resolver` o `/rechazar` | `admin`, `presidenta` | Finaliza con motivo |
| `GET` | `/api/v1/privacidad/solicitudes/:id/acceso` | `admin`, `presidenta` | Entrega datos con DNI enmascarado y audita el acceso |

Las reuniones y tareas se filtran por Estaca; las del Centro son de solo lectura para roles de Estaca.
Una tarea independiente indica `estacaId` al crearse. Cumplir un acuerdo y completar su tarea son
acciones independientes. El adaptador de Trello por defecto no está configurado: el intento queda
como `fallida` con `syncError`. Solo una respuesta externa con id de tarjeta marca `sincronizada`.

Ejemplo de sesión:

```bash
# 1) Iniciar sesión y guardar la cookie
curl -c cookies.txt -H "content-type: application/json" -H "origin: http://localhost:4000" \
  -d '{"email":"tu@correo.pe","password":"…"}' http://localhost:4001/api/v1/auth/login

# 2) Usar la sesión
curl -b cookies.txt http://localhost:4001/api/v1/auth/me
```

**Roles:** `admin` · `presidenta` · `vicepresidente` · `coordinador` · `voluntario` · `lectura`.

La presidenta tiene todo el poder; los demás integrantes de la Presidencia son vicepresidentes (los roles internos
rotan y no se reflejan en el sistema). `admin` y `presidenta` administran: usuarios, catálogos, Estacas y barrios,
cargos de la Presidencia, documento y privacidad. El `vicepresidente` opera en todas las Estacas (personas,
actividades, asistencia, finanzas, proveedores, reuniones, tareas e integraciones) y consulta privacidad, pero no administra.

## ⚙️ Configuración

Variables en `.env` (plantilla en [`.env.example`](.env.example)). El backend las valida al arrancar y
**no inicia** si falta una obligatoria.

| Variable | Obligatoria | Descripción |
|---|:---:|---|
| `DATABASE_URL` | ✔ | Conexión a PostgreSQL |
| `SESSION_SECRET` | ✔ | Firma el token de sesión (≥ 32 caracteres) |
| `APP_ENCRYPTION_KEY` | ✔ | Cifrado de credenciales y datos sensibles (≥ 32 caracteres) |
| `DOCUMENT_PEPPER` | ✔ | Secreto independiente para el índice ciego del DNI (≥ 32 caracteres) |
| `PORT` | | Puerto de la API (4001) |
| `CORS_ORIGINS` | en producción | Orígenes del frontend, separados por coma (desarrollo: `http://localhost:4000`) |
| `APP_PUBLIC_URL` | en producción | URL pública de esta API (desarrollo: `http://localhost:4001`) |
| `SESSION_TTL_HOURS` | | Duración de la sesión, en horas (8) |
| `ENABLE_DOCS` | | Swagger UI; activo salvo en producción |
| `RATE_LIMIT_MAX` | | Peticiones por minuto por IP (120) |
| `LOGIN_RATE_LIMIT_MAX` | | Intentos de login por minuto por IP (10) |
| `TRUST_PROXY` | | Confía en la IP reenviada por el proxy para limitar login (false) |
| `ARCHIVOS_DIR` | | Carpeta privada para fotos (por defecto `.local/archivos`); respaldar junto con la base de datos |
| `TRELLO_API_KEY`, `TRELLO_TOKEN` | | Integración con Trello |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Integración con Google Calendar |
| `GOOGLE_REDIRECT_URI` | | URL de retorno OAuth registrada en Google Cloud (por defecto `APP_PUBLIC_URL` + `/api/v1/integraciones/google/callback`) |
| `FRONTEND_URL` | en producción | Adónde vuelve el navegador tras autorizar Google (desarrollo: `http://localhost:4000`) |
| `ANTHROPIC_API_KEY` | | Clave de la API de Anthropic. Sin ella el asistente de acuerdos queda apagado |
| `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_BASE_URL` | | Pasarela de terceros compatible con Anthropic, **solo para pruebas con datos sintéticos**: ve todo lo que se le envía y puede alterar las respuestas. Con `ANTHROPIC_BASE_URL` el asistente pide el JSON dentro del prompt y registra una advertencia al arrancar |
| `ASISTENTE_ACTIVO` | | Interruptor de emergencia: `false` apaga el asistente aunque haya clave (true) |
| `ASISTENTE_MODELO` | | Modelo del asistente (`claude-opus-5-5`) |
| `ASISTENTE_ESFUERZO` | | Razonamiento del modelo: `low`, `medium` o `high` (`medium`) |
| `ASISTENTE_MAX_CARACTERES` | | Máximo de caracteres por minuta enviada al modelo (12000) |
| `ASISTENTE_CUOTA_DIARIA` | | Análisis por usuario y día, en hora de Lima (20) |
| `ASISTENTE_TOPE_MENSUAL_USD` | | Tope de gasto estimado por mes en USD; `0` bloquea el asistente (5) |
| `ASISTENTE_MODELO_CHAT` | | Modelo del chat de Jasito, más barato que el de análisis (`claude-sonnet-5-5`) |
| `ASISTENTE_CUOTA_CHAT_DIARIA` | | Mensajes de chat con IA por usuario y día; al agotarlos Jasito responde en modo básico (60) |

## 🤖 Asistente de acuerdos (IA)

La secretaria pega las notas de la reunión semanal en texto plano y el asistente propone los **acuerdos** (qué, quién y para cuándo).
Durante la semana, el sistema recuerda a la Presidencia lo que sigue abierto, y **Jasito** (el asistente con mascota animada) responde preguntas sobre el
sistema y sobre los acuerdos de cada persona. Son cuatro piezas independientes:

| Pieza | ¿Usa IA? | Cómo funciona |
|---|:---:|---|
| **Análisis de notas** | Sí (una llamada por reunión) | `POST /asistente/reuniones/:id/analizar` devuelve un **borrador**; la persona lo revisa y confirma. Nada se crea solo |
| **Chat de Jasito** | Sí (una llamada por mensaje) | `POST /asistente/chat`. Responde con la **guía del sistema** y, si la pregunta lo pide, con los acuerdos de la persona (con su alcance de Estaca). Solo orienta y resume: no crea ni cambia nada. Si la IA no está disponible responde en **modo básico** con reglas fijas |
| **Seguimiento semanal** | No | Reglas fijas por fecha límite (vencido, vence hoy, vence en ≤ 2 días, pendiente) calculadas al consultar, con el cumplimiento por reunión |
| **Medición** | No | Cada análisis guarda tokens, costo estimado y qué hizo la persona con las propuestas (`assistant_runs`) |

**Activarlo:** agrega `ANTHROPIC_API_KEY` al `.env` (o a las variables del hosting) y reinicia. Sin clave el asistente queda apagado y el resto
del sistema no se afecta; `GET /api/v1/asistente/estado` lo informa. Nunca pongas la clave en el frontend ni en git.

**Control de gasto** (en este orden, antes de llamar al modelo): máximo de caracteres por minuta, cuota diaria por usuario y tope mensual de gasto
estimado; además un interruptor `ASISTENTE_ACTIVO`. El chat tiene su propia cuota diaria (`ASISTENTE_CUOTA_CHAT_DIARIA`) y su propio modelo; el tope mensual suma ambos usos. El costo se estima con precios de lista (`domain/costo.ts`); revísalos al cambiar de modelo.

**Probarlo sin gastar:** las pruebas usan dobles en memoria y un cliente de Claude simulado (`test/asistente`). Para medir la calidad real contra
la API: `pnpm run asistente:eval` muestra el costo estimado y **no llama a la API** hasta que repitas con `--si`. Compara modelos con
`--modelo claude-sonnet-5-5`; el informe queda en `.local/asistente-eval/`.

Detalle del diseño, privacidad y decisiones: [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md) §11.

## 🔐 Seguridad

El diseño sigue el marco **OWASP** como medio para cumplir el principio de seguridad de la
**Ley 29733** (Protección de Datos Personales del Perú).

| Riesgo OWASP | Control implementado |
|---|---|
| **A01** Control de acceso roto | Todo endpoint exige sesión por defecto; roles con guardia global; rol leído de la BD en cada petición |
| **A02** Fallas criptográficas | Contraseñas con bcrypt; token de sesión de 256 bits guardado solo como HMAC; cookie `__Host-` + `Secure` en producción |
| **A03** Inyección | Validación zod en toda entrada; consultas parametrizadas (Drizzle) |
| **A05** Mala configuración | Helmet, CORS por lista, variables validadas, Swagger apagable |
| **A07** Fallas de autenticación | Bloqueo tras 5 fallos por cuenta, límite de 10 intentos de login por minuto por IP (429 al excederlo), error único anti-enumeración, contraseña temporal obligatoria de cambiar, sesiones revocables |
| **CSRF** | Cookie `SameSite=Lax` + verificación de `Origin` en escrituras |

El módulo `proteccion-datos` ofrece cifrado AES-256-GCM del DNI, índice ciego HMAC-SHA256 con
`DOCUMENT_PEPPER` y enmascarado `****1234`. El texto cifrado usa el formato
`v1:<nonce>:<tag>:<cipher>`; cada cifrado usa un nonce aleatorio. Los módulos que almacenen DNI
deben usar este puerto y restringir el acceso al valor descifrado.

El documento es opcional y solo lo tienen los miembros de la Presidencia (cargos de Centro): se registra
al asignar el cargo (`POST /api/v1/comite` con `dni`), se borra solo cuando la persona se queda sin cargo
activo de Centro y ambos eventos quedan en la auditoría. Participantes y voluntarios no tienen DNI.

La Presidencia del Centro JAS solo tiene dos cargos de Centro: Presidenta y Vicepresidente (los roles internos
rotan y no se reflejan en el sistema). Quien deja la Presidencia pasa a ser voluntario activo, sin perder su ficha.
`GET /api/v1/comite?alcance=centro` lista la Presidencia y `alcance=estaca|barrio` los líderes JAS por Estaca y barrio.

**Pendiente:** política de retención. Ver la [hoja de ruta](#-hoja-de-ruta).

## 🗂 Estructura del proyecto

```
src/
├── main.ts · bootstrap.ts        arranque y configuración global
├── app.module.ts                 aquí se registra cada módulo nuevo
├── config/                       variables de entorno validadas (zod)
├── common/                       errores de dominio y filtros
├── database/                     schema Drizzle y conexión
└── modules/
    ├── auth/                     sesiones, login, guardias, roles
    ├── estacas/                  módulo de referencia (copiar para uno nuevo)
    │   ├── domain/               reglas del negocio puras
    │   ├── application/          casos de uso + puertos
    │   ├── infrastructure/       adaptadores (BD, servicios externos)
    │   └── presentation/         controladores HTTP y DTOs
    └── health/
drizzle/                          migraciones generadas
openapi/openapi.json              contrato de la API
test/                             pruebas (casos de uso y HTTP)
scripts/                          utilidades (crear admin, exportar OpenAPI)
docs/ARQUITECTURA.md              arquitectura explicada en simple
AGENTS.md · GEMINI.md             reglas para agentes de IA
```

## ✅ Pruebas y calidad

### Migración desde el sistema anterior

Con la BD destino migrada y `pnpm run db:seed:estructura` ejecutado, prepara una vista previa:

```bash
pnpm run etl:legacy --source "<DATABASE_URL_DEL_ORIGEN>" --dry-run --report .local/etl-preview.json
```

Revisa `tablas` y `rechazos` antes de cargar. El reporte solo contiene conteos, ID legado,
motivo y, para líderes, rol y barrio; nunca nombre, contacto ni DNI. `--dry-run` no escribe en
la BD destino. Para cargar, repite sin `--dry-run` y con otra ruta de reporte. La carga usa una
transacción y se puede repetir sin duplicar filas. Los reportes existentes no se sobrescriben.

Los líderes del origen no tienen DNI y se rechazan con `sin_documento`. Cuando haya documentos
verificados, guarda `legacy_id,documento` en un CSV dentro de `scripts/etl/local/` (ignorado por
git) y añade `--document-map scripts/etl/local/lideres.csv`. Un DNI inválido se rechaza. El
script cifra el DNI con `DocumentProtector` y fusiona perfiles por su índice ciego.

La estructura territorial del origen corresponde a la Estaca PAU y sus barrios ya cargados.
No se migran cuentas de `users`; las referencias a usuarios quedan vacías. Las referencias
textuales de líder y responsable que no se pueden verificar se informan como rechazos de
asociación. Las tarjetas de Trello legadas no se marcan como sincronizadas sin confirmación
externa; se informa cada caso en el reporte. Las URL de fotos legadas también se informan:
`photo_key` exige una clave de almacenamiento privado, por lo que esas URL requieren una
carga de archivos separada y no se copian como si fueran claves privadas.

| Comando | Qué hace |
|---|---|
| `pnpm run start:dev` | API con recarga automática |
| `pnpm run build` · `pnpm start` | Compila y ejecuta producción |
| `pnpm run lint` | ESLint |
| `pnpm run typecheck` | Verificación de tipos |
| `pnpm test` | Pruebas (casos de uso y flujo HTTP completo) |
| `pnpm run test:integration` | Crea y migra `sig_jas_test`, y prueba repositorios Drizzle con PostgreSQL real |
| `pnpm run db:generate` | Genera una migración desde `src/database/schema.ts` |
| `pnpm run db:migrate` | Aplica migraciones |
| `pnpm run openapi:export` | Regenera `openapi/openapi.json` |
| `pnpm run auth:create-admin` | Crea el primer administrador |
| `pnpm run db:seed:demo` | Carga datos **sintéticos** de demostración (20 personas en las 7 Estacas, 6 actividades, finanzas, reuniones, tareas y un usuario por rol). Idempotente; requiere `db:seed:estructura` y `db:seed:cargos` antes. Se niega a correr en producción o contra una BD no local (`--permitir-remoto` para forzarlo) |
| `pnpm run db:seed:demo --limpiar` | Elimina solo lo que creó el seed de demostración |
| `pnpm run asistente:eval` | Evalúa al asistente con 10 casos sintéticos y mide los acuerdos correctos de punta a punta. Sin `--si` solo muestra el costo estimado; con `--si` llama a la API y gasta saldo |

El CI ejecuta lint, tipos, pruebas, build y comprueba que `openapi/openapi.json` esté al día.
Para las pruebas de integración locales, inicia PostgreSQL con `docker compose up -d db` y ejecuta
`pnpm run test:integration`. El comando usa solo `sig_jas_test`, limpia los datos sintéticos entre
pruebas y nunca migra `sig_jas`. Si cambian las credenciales o el puerto, define `DATABASE_URL`
con una URL cuyo nombre de base sea exactamente `sig_jas_test`. En CI se usa PostgreSQL 16.

## 🌿 Flujo de trabajo

```mermaid
gitGraph
    commit id: "v0.1"
    branch dev
    checkout dev
    commit id: "integración"
    branch feat/usuarios
    checkout feat/usuarios
    commit id: "caso de uso"
    commit id: "pruebas"
    checkout dev
    merge feat/usuarios
    branch fix/bloqueo
    checkout fix/bloqueo
    commit id: "corrección"
    checkout dev
    merge fix/bloqueo
    checkout main
    merge dev tag: "v0.2.0"
```

| Rama | Propósito |
|---|---|
| `main` | Producción. Solo recibe versiones estables desde `dev`, etiquetadas `vX.Y.Z` |
| `dev` | Integración. Aquí se junta todo el trabajo |
| `feat/…` `fix/…` `refactor/…` `test/…` `docs/…` `chore/…` | Una tarea pequeña, creada desde `dev` |
| `agent/<claude\|codex\|gemini>/<tarea>` | Trabajo de un agente de IA |

**Reglas**

1. Nadie trabaja directo en `main` ni en `dev`: siempre una rama nueva desde `dev`.
2. Una rama = una tarea. Se abre un **Pull Request hacia `dev`**.
3. El PR pasa el CI y se fusiona con *merge commit* (ver «Flujo de ramas» en AGENTS.md).
4. Todo bug corregido incluye su prueba de regresión.
5. Commits en [Conventional Commits](https://www.conventionalcommits.org/): `feat(asistencia): …`, `fix(auth): …`.

## 🤖 Trabajo con agentes de IA

Este repo está preparado para que **Claude Code, Codex y Gemini (Antigravity)** trabajen en paralelo sin
pisarse. Cada tarea es un *issue* con alcance, archivos permitidos y criterios de aceptación.

| Agente | Rol | Etiqueta |
|---|---|---|
| **Claude Code** | Arquitectura, seguridad, contratos, revisión | `agente:claude` |
| **Codex** | Módulos, endpoints, migraciones, pruebas | `agente:codex` |
| **Gemini (Antigravity)** | Verificación contra el frontend y documentación | `agente:gemini` |

Para delegar una tarea, abre el CLI en la raíz del repo y pide:

```text
Lee AGENTS.md y resuelve el issue #<número>. Trabaja en una rama agent/<tu-nombre>/<tarea> desde dev.
```

Las reglas completas están en [`AGENTS.md`](AGENTS.md).

## 🗺 Hoja de ruta

- [x] Esqueleto del backend, validación de entorno, OpenAPI y CI
- [x] Autenticación, sesiones y RBAC
- [ ] Gestión de usuarios con reglas anti escalada de privilegios
- [ ] Entidad Estaca y alcance de permisos por Estaca
- [ ] Migración de módulos: participantes, actividades, asistencia, finanzas, proveedores, reuniones
- [ ] Acuerdos directivos → tarjetas de Trello (con reporte honesto de fallos)
- [ ] Integración del cifrado de DNI con personas, auditoría persistente, enmascarado por rol y derechos ARCO
- [ ] Actas en PDF/Excel y carga masiva CSV con vista previa
- [ ] Despliegue y respaldos

## 🔗 Repositorios relacionados

| Repo | Contenido |
|---|---|
| [`SIG_CENTRO_JAS_FRONTEND`](https://github.com/fransvargas/SIG_CENTRO_JAS_FRONTEND) | Interfaz web (Nuxt) |
| `SIG_CENTRO_JAS_BACKEND` (este) | API REST |

---

<div align="center">

Proyecto de fin de carrera · Universidad Católica de Santa María · Centro JAS Arequipa

</div>
