# Arquitectura del backend (explicada en simple)

## 1. La idea en una frase

El backend es **una casa con habitaciones independientes**: cada módulo (asistencia, finanzas,
acuerdos…) es una habitación con su propia puerta. Se agrega una habitación nueva sin tocar las demás.
Si algún día una habitación crece tanto que necesita su propio edificio, se muda sin rehacer la casa.

Esto se llama **monolito modular**. No es lo mismo que el "monolito enredado" del que te hablaron:

| | Monolito enredado (el que da problemas) | Monolito modular (el nuestro) |
|---|---|---|
| Código | Todo mezclado, todos usan todo | Cada módulo es una carpeta aislada |
| Cambiar algo | Puede romper cualquier parte | Solo afecta a su módulo |
| Agregar un módulo | Se toca código de otros | Se copia una carpeta y se registra |
| Crecer | Hay que reescribir | Se separa el módulo que lo necesite |

## 2. Las tres decisiones

| Pregunta | Decisión | Por qué |
|---|---|---|
| ¿Cómo se parte el sistema? | **Frontend y backend separados** que hablan por HTTP (API REST) | Cada uno evoluciona y se despliega solo; otros clientes pueden usar la API |
| ¿Cómo se organiza el backend? | **Monolito modular** | Una sola aplicación que desplegar, pero con fronteras claras |
| ¿Cómo se organiza cada módulo? | **Capas con puertos** (hexagonal pragmático) | El negocio no depende de la base de datos ni de Trello |

**Por qué no microservicios ni SOA:** exigen varios servicios, redes entre ellos y mucha operación.
Con ~900 usuarios es un costo sin beneficio. La estructura modular deja la puerta abierta a hacerlo
**después**, módulo por módulo, si hay una razón real.

## 3. Qué tiene cada parte del backend

| Parte | Carpeta | Responsabilidad | Ejemplo |
|---|---|---|---|
| **Presentación** | `modules/<x>/presentation` | Recibe la petición HTTP, valida los datos y responde | `EstacasController` |
| **Aplicación** | `modules/<x>/application` | Casos de uso: "qué puede hacer el sistema" | `CrearEstaca` |
| **Dominio** | `modules/<x>/domain` | Reglas del negocio puras, sin tecnología | `Estaca`, `EstacaDuplicadaError` |
| **Puertos** | `modules/<x>/application/ports` | Lo que el caso de uso necesita, sin decir cómo | `EstacaRepository` |
| **Infraestructura** | `modules/<x>/infrastructure` | Cómo se resuelve en la práctica: BD, Trello, Google | `EstacaDrizzleRepository` |
| **Base de datos** | `database/` | Tablas y conexión, un archivo de esquema por dominio (`schema/identity.ts`, `activities.ts`, `finance.ts`, `meetings.ts`, `privacy.ts`) | `schema/index.ts` |
| **Configuración** | `config/` | Variables de entorno validadas | `env.ts` |
| **Estructura y catálogos** | `modules/estacas`, `modules/barrios`, `modules/catalogos` | Gestionan Estacas, barrios y listas editables | `GestionarBarrios` |
| **Común** | `common/` | Piezas compartidas: errores, guardias | `RequireAuthGuard` |
| **Módulos** | `modules/` | `actividades`, `archivos` (fotos y documentos de asistencia), `asistencia` (incluye `reportes-asistencia`), `auditoria`, `auth`, `barrios`, `catalogos`, `dashboard` (incluye `plantilla`), `estacas`, `finanzas`, `solicitudes-presupuesto`, `health`, `integraciones`, `asistente` (análisis de notas con IA y seguimiento de acuerdos), `personas` (incluye participantes, voluntarios y comité), `privacidad`, `proteccion-datos`, `proveedores`, `reuniones` (incluye acuerdos), `tareas`, `usuarios` | `PersonasModule` |

Regla de dependencia (la única que hay que recordar): **las flechas apuntan hacia el centro**.

```
 HTTP ──► presentation ──► application ──► domain
                               │
                               ▼ (puerto)
                         infrastructure ──► PostgreSQL / Trello / Google
```

El dominio no importa nada de NestJS ni de la BD. Por eso las reglas se prueban rápido y,
si cambia Trello o la base de datos, solo se reemplaza un adaptador.

## 4. Cómo agregar un módulo nuevo

1. Copia la carpeta `src/modules/estacas` como `src/modules/<modulo>`.
2. Cambia nombres: entidad, puerto, casos de uso, controlador.
3. Si necesita tabla: agrega su archivo en `src/database/schema/`, expórtalo desde `schema/index.ts` y ejecuta `pnpm run db:generate`.
4. Regístralo en una línea en `src/app.module.ts`.
5. Escribe las pruebas de los casos de uso (con un repositorio en memoria) y de permisos (401/403/2xx).

No se modifica ningún otro módulo. Eso es lo que lo hace escalable.

**No todo necesita las cuatro capas.** Un catálogo simple (CRUD) puede ser controlador + servicio +
repositorio. Las capas completas se usan donde hay reglas de negocio reales (asistencia, acuerdos,
presupuesto) y en toda integración externa (Trello, Google, WhatsApp).

## 5. Cómo se ven los endpoints

| Qué | Dónde |
|---|---|
| **Swagger UI** (ver y probar endpoints en el navegador) | `http://localhost:4001/docs` |
| Contrato en archivo (para el frontend y para revisar cambios) | `openapi/openapi.json` |
| Código de cada endpoint | `modules/<x>/presentation/*.controller.ts` |

Todos los endpoints de negocio cuelgan de `/api/v1/…`. La versión en la URL permite cambiar el contrato
en el futuro sin romper a los clientes existentes (`/api/v2`). Los de salud (`/health`) no llevan versión.

Cada operación protegida con `@Roles` publica sus roles en el contrato como `x-roles`; si falta, basta con tener sesión. Así el
frontend verifica sus permisos contra lo que el backend aplica de verdad, sin copiarlos a mano. La prueba
`test/matriz-permisos.spec.ts` comprueba que `x-roles` coincide con la política y que cada rol ajeno recibe 403.

## 6. Base de datos: SQL (relacional)

**PostgreSQL**, que es **SQL**. No NoSQL. Por qué:

| Necesidad del SIG | Por qué SQL |
|---|---|
| Personas ↔ Estacas ↔ actividades ↔ asistencia ↔ finanzas están relacionadas | Las relaciones y claves foráneas garantizan que no queden datos huérfanos |
| Dinero en soles | `NUMERIC` exacto, sin errores de redondeo |
| Reportes y tableros (totales por Estaca, % asistencia, costo por asistente) | SQL agrupa y suma directamente |
| Datos personales sensibles | Transacciones (ACID), auditoría y control de acceso maduros |
| Campos flexibles puntuales | PostgreSQL tiene `jsonb` para eso, sin renunciar a SQL |

NoSQL (MongoDB, Firestore) sería mejor para datos sin estructura fija o con volúmenes enormes de eventos.
Este sistema es lo contrario: datos estructurados, relacionados y con reglas.

## 7. Cuándo y cómo escalar

| Situación | Qué se hace | Qué NO hace falta |
|---|---|---|
| Se necesita un módulo nuevo | Copiar la carpeta de un módulo y registrarlo | Tocar los demás |
| Más tráfico | Más instancias de la API (la sesión no depende del servidor) y/o una BD más grande | Reescribir nada |
| Un proceso es lento (actas PDF, envíos masivos) | Sacarlo a una **cola de trabajos** en segundo plano | Microservicios |
| Un módulo crece mucho o tiene un equipo propio | Extraerlo a su propio servicio; ya tiene frontera y contrato | Rehacer el sistema |
| Otra aplicación necesita los datos (móvil, BI) | Consumir esta misma API o vistas SQL de solo lectura | Duplicar lógica |

## 8. Seguridad (marco OWASP)

La matriz de `test/matriz-permisos.spec.ts` enumera método, ruta y roles permitidos para cada operación
protegida del contrato `openapi/openapi.json`. Falla si aparece una operación nueva sin política, comprueba
401 sin sesión y 403 con un rol excluido cuando existe. Las rutas disponibles para todos los roles
autenticados no tienen un rol excluido que permita esperar 403. CI ejecuta la matriz y
`pnpm audit --prod --audit-level=high`.

Reuniones, acuerdos y tareas solo las leen los roles de staff (`voluntario` y `lectura` reciben 403).
Las sesiones caducadas o revocadas se eliminan al arrancar y cada hora, con un día de retención;
el rastro permanente de accesos queda en `audit_log`.

La respuesta autorizada de `POST /api/v1/personas/{id}/revelar-documento` devuelve el DNI completo por
diseño del contrato actual; exige rol, motivo, auditoría y límite de uso. Por ello, la prohibición de
DNI completo en respuestas se aplica a las demás operaciones. Cambiar esta excepción requiere una
decisión de contrato fuera del alcance de la matriz.

Lo que el esqueleto ya aplica, y por qué importa para la Ley 29733:

- Endpoints protegidos **fallan cerrado** (401 hasta que exista la guardia real).
- Entrada validada con zod en el borde (inyección, A03).
- Cabeceras de seguridad (helmet) y límite de peticiones.
- CORS solo para los orígenes configurados.
- Secretos solo por variables de entorno validadas; nunca en el código.

Pendiente (ver README, "Estado"): autenticación y roles, alcance por Estaca, cifrado de DNI, enmascarado
por rol, auditoría de lecturas, derechos ARCO y consentimiento.

## 9. Modelo de datos

Fuente de verdad: `src/database/schema/*.ts` (por dominio). Aquí solo se explica el porqué.
El ETL legado vive en `scripts/etl/`: une personas por índice ciego de DNI, informa rechazos y permite vista previa sin escrituras.
`audit_log` registra actor, acción, entidad y fecha; su metadata solo contiene nombres de campos permitidos.
Las solicitudes de presupuesto siguen `Solicitado → Desembolsado → Reportado` (solo avanza un paso; desembolsar es de admin y presidenta) y su total es la suma SQL de sus ítems. Los documentos de asistencia se guardan como archivos privados y su tipo se decide por el contenido. La cuenta bancaria de la Presidencia se cifra (`SecretProtector`), se lista enmascarada solo a admin y presidenta, se revela con motivo (auditado, 30 por hora) y se borra al dejar la Presidencia; subcomité y banco son catálogos editables.

Finanzas suma importes `NUMERIC` en SQL y divide los egresos entre los registros de asistencia presente o tarde de las actividades con gasto; sin asistentes, el costo es `null`.

```mermaid
erDiagram
    STAKES ||--o{ WARDS : "tiene"
    STAKES ||--o{ PEOPLE : "agrupa"
    WARDS  ||--o{ PEOPLE : "pertenece"
    PEOPLE ||--o| PARTICIPANT_PROFILES : "es"
    PEOPLE ||--o| VOLUNTEER_PROFILES : "es"
    PEOPLE ||--o{ LEADER_ASSIGNMENTS : "ocupa"
    LEADERSHIP_POSITIONS ||--o{ LEADER_ASSIGNMENTS : "define"
    USERS  }o--o| PEOPLE : "cuenta de"
    USERS  }o--o| STAKES : "alcance"
    USERS  ||--o{ SESSIONS : "abre"

    STAKES ||--o{ ACTIVITIES : "organiza"
    ACTIVITIES ||--o{ ACTIVITY_ASSIGNMENTS : "asigna"
    PEOPLE ||--o{ ACTIVITY_ASSIGNMENTS : "participa"
    ACTIVITIES ||--o{ ATTENDANCE : "registra"
    PEOPLE ||--o{ ATTENDANCE : "asiste"
    ACTIVITIES ||--o{ FINANCIAL_TRANSACTIONS : "gasta"
    ACTIVITIES ||--o{ TASKS : "genera"

    MEETINGS ||--o{ AGREEMENTS : "produce"
    AGREEMENTS }o--o| TASKS : "se ejecuta en"
    PEOPLE ||--o{ AGREEMENTS : "responsable"
    SUPPLIERS ||--o{ SUPPLIER_PRICING_ITEMS : "cotiza"
    PEOPLE ||--o{ CONSENTS : "otorga"
    PEOPLE ||--o{ DATA_SUBJECT_REQUESTS : "ejerce ARCO"
```

### Decisiones

| # | Decisión | Por qué |
|---|---|---|
| 1 | **`stakes` y `wards` son tablas**, no enums | Hay 7 Estacas y ~56 barrios; agregar uno no debe exigir una migración. Reemplaza al enum `jas_barrio` |
| 2 | **Persona única (`people`)** con perfiles (`participant_profiles`, `volunteer_profiles`, `leader_assignments`) | Antes eran 4 tablas con el DNI duplicado y sin relación; una persona puede ser participante, voluntaria y líder a la vez |
| 3 | **DNI cifrado + índice ciego HMAC, opcional y solo para la Presidencia** (`document_number_encrypted`, `document_number_hash`; `people_document_all_or_none`) | Permite buscar y garantizar unicidad sin guardar el DNI en claro; el resto del padrón no lo guarda (minimización, Ley 29733) (un SHA-256 simple de 8 dígitos se revierte por fuerza bruta) |
| 4 | **Nada derivado se guarda**: asistencias de una persona, horas de voluntario, gasto de una actividad | Un contador guardado se desincroniza; se calcula en SQL |
| 5 | **Relaciones reales en vez de arreglos** (`activity_assignments`, `meeting_attendees`) | Integridad referencial; los `text[]` de ids no pueden tener llaves foráneas |
| 6 | **Acuerdos con responsable por FK y vínculo a tarea** | Es el problema central del PFC: dar seguimiento a lo acordado y llevarlo a Trello |
| 7 | **`external_sync_status`** en tareas | El sistema anterior marcaba "sincronizado" con un id falso; ahora el estado es honesto (`fallida` guarda el error) |
| 7a | **Reuniones, acuerdos y tareas independientes** | `tasks.stake_id` permite alcance aun sin actividad; crear tarea desde acuerdo copia responsable y plazo, y cumplir uno no completa el otro. El adaptador externo sin configurar registra `fallida`; solo un id real de tarjeta confirma `sincronizada`. |
| 8 | **Catálogos editables en `catalog_items`** (áreas, roles, categorías, tipos) | Una sola tabla para listas que el negocio edita; los enums quedan solo para estados cerrados (estado, prioridad, tipo de movimiento) |
| 9 | **`attendance.ward_id` es una instantánea** | Si la persona cambia de barrio, el histórico de asistencia no se reescribe |
| 9a | **Reporte de asistencia por sesión** | Cada generación guarda esperados, presentes, porcentaje y desglose por barrio calculados en SQL, sin nombres ni DNI |
| 10 | **Reporte guardado = instantánea jsonb sin datos personales** | Es un registro histórico inmutable; el sistema anterior copiaba nombre y DNI en cada reporte |
| 11 | **`consents` y `data_subject_requests`** | Soporte estructural de consentimiento y derechos ARCO de la Ley 29733 |
| 12 | **Integraciones a nivel Centro/Estaca** (`integration_connections`) | Antes cada usuario tenía su propia conexión a Trello/Google (INT-03) |
| 13 | **Restricciones en la BD**: importes > 0, calificación 1–5, unicidad sin distinguir mayúsculas | Los datos inválidos no deben poder entrar ni por error de código |
| 14 | **Estado real del voluntario calculado en SQL** (`src/database/volunteer-activity.ts`) | El estado guardado es Activo o Inactivo marcado a mano; el que se muestra pasa a Inactivo si pasan 60 días sin actividad (ingreso, reactivación manual, actividad ya iniciada a la que fue asignado o tarea completada). No hay tareas programadas ni datos duplicados; pasar a Activo a mano reinicia el plazo (`volunteer_profiles.reactivated_on`) |

El módulo `integraciones` guarda las conexiones en `integration_connections` (Centro o Estaca, secreto
cifrado con `SecretProtector`, una clave derivada distinta a la de los documentos). Cada proveedor entra por un
puerto (`TrelloClient`, `AppsScriptClient`, `GoogleCalendarClient`): agregar otro es un adaptador nuevo. Otros módulos
solo conocen `TrelloGateway`; `tareas` lo adapta a su `TaskSyncPort`. Para una tarea se usa la conexión de su
Estaca y, si no existe, la del Centro; sin lista configurada la tarea queda `fallida`, nunca `sincronizada`.
Apps Script solo recibe datos minimizados (sin documento, teléfono ni correo), exige una clave compartida generada
por el sistema y solo se envía a `script.google.com`. En Google Calendar el `state` OAuth va firmado y atado al
usuario con sesión; los eventos se escriben de forma idempotente con una clave propia y, si ninguno se escribe, se
informa el fallo.

El módulo `privacidad` conserva cada consentimiento con finalidad, versión, canal, fecha,
registrador y revocación. Las solicitudes siguen `recibida → en_proceso → resuelta|rechazada`.
El vencimiento se calcula desde la recepción: 20 días para acceso y 10 para los otros derechos,
según el [artículo 69 del Reglamento de la Ley 29733](https://cdn.www.gob.pe/uploads/document/file/7568330/6426760-decreto-supremo-n-016-2024-jus-reglamento-de-la-ley-n-29733-ley-de-proteccion-de-datos-personales-publicado-nov-2024.pdf)
(DS 016-2024-JUS). La respuesta de acceso
enmascara el DNI y se audita antes de entregarse. Al resolver una cancelación se conserva la fila
`people` y sus referencias: se vacían los campos de contacto y perfil personal, se reemplaza el
documento, se marca inactiva y se fija
`anonymized_at`. El historial de consentimiento y solicitudes permanece enlazado.

### Alcance por Estaca (regla de permisos)

| Rol | `users.stake_id` | Puede ver y editar |
|---|---|---|
| `admin`, `presidenta`, `vicepresidente` | `NULL` | Todas las Estacas |
| `coordinador`, `voluntario`, `lectura` | **obligatorio** | Solo datos de su Estaca (y los del Centro en modo lectura) |

Las filas con `stake_id = NULL` (actividades, reuniones, transacciones) son **del Centro**: las leen todos, solo los roles de
Centro las escriben. El filtro por Estaca se aplica en el repositorio (nunca solo en el controlador), para que ningún módulo
nuevo pueda olvidarlo.

**Cómo se aplica (código):** `scopeOf(usuario)` → `StakeScope` (`all` / `stake` / `none`), `@CurrentScope()` en el controlador,
`stakeFilter(columna, scope)` en las consultas Drizzle y `canReadStake`/`canWriteStake` para decisiones puntuales.
Un rol de Estaca sin `stake_id` resuelve a `none` y no ve nada. Al crear o editar usuarios se valida la coherencia
rol ↔ Estaca (los roles de Estaca la exigen; los de Centro no la tienen).

### Qué NO está resuelto todavía
- Las firmas y aprobaciones de actividades se eliminaron (decisión del Centro JAS, 30-oct-2026); las firmas de conformidad del presupuesto son de papel.
- `pnpm run db:seed:estructura` carga las 7 Estacas del Centro JAS con sus barrios (`scripts/estructura/estacas.ts`) y los catálogos iniciales.
- Los cargos de liderazgo se cargan con `pnpm run db:seed:cargos`. Los cargos de Centro son solo Presidenta y
  Vicepresidente; los demás cargos de Centro del modelo anterior quedan desactivados (migración 0018).
- La migración de datos desde el sistema anterior tiene su ETL en `scripts/etl` (`pnpm run etl:legacy --source <DATABASE_URL> --dry-run`); ejecutarla con datos reales es una tarea operativa aparte.

## 10. Decisiones registradas

| # | Decisión | Alternativas descartadas |
|---|---|---|
| 1 | Backend y frontend en repos separados | Un solo paquete fullstack |
| 2 | Monolito modular | Microservicios, SOA |
| 3 | NestJS + Fastify | Express, Hono, Nitro suelto |
| 4 | PostgreSQL + Drizzle | MongoDB, Firestore, Prisma, TypeORM |
| 5 | Contrato OpenAPI generado desde zod | Tipos duplicados a mano |
| 6 | Capas con puertos solo donde hay reglas o integraciones | Clean Architecture total en todo |

## 11. Asistente de acuerdos (IA)

**Problema.** La secretaria anota los acuerdos de la reunión semanal en texto plano y el seguimiento durante la semana es manual: el diagnóstico del
PFC midió 35 % de compromisos olvidados o retrasados. El asistente convierte las notas en acuerdos estructurados y recuerda lo que sigue abierto.

```mermaid
flowchart LR
    S([Secretaria]) -- "pega notas" --> A[POST analizar]
    A --> L{Límites<br/>cuota · tope · tamaño}
    L -- ok --> M[LlmClient<br/>Claude · salida estructurada]
    M --> D[Dominio<br/>emparejar responsables<br/>validar plazos]
    D --> B([Borrador])
    B -- "la persona revisa y confirma" --> R[POST /reuniones/:id/acuerdos<br/>endpoints existentes]
    R --> G[(agreements)]
    G --> W[GET seguimiento<br/>reglas por fecha]
    A -. "tokens · costo · revisión" .-> U[(assistant_runs)]
```

| Pieza | ¿Usa IA? | Dónde |
|---|:---:|---|
| Análisis de notas | Sí, una llamada por reunión | `modules/asistente` (casos de uso `AnalizarMinuta`, `RegistrarRevision`) |
| Chat de Jasito | Sí, una llamada por mensaje | `ConversarAsistente`, `domain/guia-sistema.ts` y `domain/contexto-chat.ts` |
| Seguimiento semanal | No | `domain/seguimiento.ts`, calculado al consultar |
| Medición y evaluación | No | `assistant_runs` y `scripts/asistente` |

### Decisiones

| # | Decisión | Por qué |
|---|---|---|
| 1 | **La IA propone, la persona decide.** El análisis devuelve un borrador y crear los acuerdos pasa por los endpoints de reuniones | Un nombre o una fecha mal entendidos tienen costo real; además se reutilizan las validaciones y el alcance por Estaca que ya existen |
| 2 | **Los recordatorios son reglas fijas, no IA** (vencido, vence hoy, vence en ≤ 2 días, pendiente) | Cuestan cero, son predecibles y se calculan al consultar: no dependen de un proceso programado ni de que el servidor esté despierto (el plan gratuito de Render lo duerme) |
| 3 | **Puerto `LlmClient`** con un adaptador `AnthropicLlmClient` | El negocio no conoce al proveedor; cambiarlo es un adaptador nuevo. Las pruebas usan un doble y nunca llaman a la red |
| 4 | **Salida estructurada validada con zod** (`messages.parse`) y `fallbacks: "default"` | Evita parsear texto libre y reintentos; ante un rechazo del modelo se informa un error, nunca un éxito simulado |
| 5 | **El emparejamiento de responsables es determinista y no adivina** (`domain/emparejar-responsable.ts`) | Con dos personas "Ana" devuelve candidatos y deja la elección a la persona; el modelo tampoco elige "por descarte" |
| 6 | **Los plazos se validan en el dominio** (fecha real, no anterior a la reunión, máximo un año) | Los modelos se equivocan con fechas relativas; lo dudoso queda `null` y marcado para revisión |
| 7 | **Zona horaria America/Lima** para "hoy" y para la cuota diaria | El servidor corre en UTC; sin esto un acuerdo vencería horas antes de tiempo |

### Chat de Jasito

`POST /asistente/chat` recibe el mensaje y los últimos turnos y devuelve `{ respuesta, estado, sugerencias, acciones, modo, aviso, fuentes, uso }`.

| # | Decisión | Por qué |
|---|---|---|
| 8 | **Recuperar contexto, no dar herramientas al modelo.** El sistema decide qué entra al prompt: la guía (`GUIA`, secciones por palabras clave) y, solo si la pregunta trata de acuerdos o plazos, el seguimiento del usuario | Una llamada por mensaje y de costo predecible; sin bucles de herramientas; el modelo nunca puede pedir más datos de los que el usuario ya puede ver. Funciona igual con una pasarela que no soporta herramientas |
| 9 | **La guía del sistema está en el código, versionada y probada** | Así Jasito no inventa pantallas: si algo no está en la guía ni en los datos, el prompt le exige decir que no lo sabe |
| 10 | **Jasito solo orienta y resume; no escribe datos.** Las `acciones` son atajos de navegación y salen de la guía, nunca del modelo | Crear o cambiar acuerdos pasa por Reuniones con confirmación humana (decisión 1) |
| 11 | **Modo básico en vez de errores.** Apagado, sin clave, cuota o tope agotados, o fallo del proveedor → `200` con `modo: "basico"`, un `aviso` y una respuesta calculada sin IA (seguimiento o guía) | El asistente sigue siendo útil, no gasta y la interfaz no muestra un error por algo que no es culpa de la persona. Los errores de programación sí se propagan |
| 12 | **Cuota y modelo propios** (`kind` en `assistant_runs`: `minuta` o `chat`) | Preguntar no debe consumir los análisis de notas; el chat usa un modelo más barato con esfuerzo bajo. El tope mensual de gasto suma ambos |

Privacidad del chat: al modelo viajan el mensaje, los turnos previos (los reenvía el navegador, así que se tratan como dato), los fragmentos de la guía,
el rol del usuario y, cuando aplica, los **textos de sus acuerdos con nombre de responsable, plazo y estado** (máx. 12, de su alcance de Estaca). Nunca ids, correos,
teléfonos ni documentos. `assistant_runs` guarda solo cifras. Las etiquetas `<guia>`, `<datos>` y `<pregunta>` se neutralizan dentro del contenido.

### Reportar y verificar acuerdos

Un acuerdo no se da por cumplido porque llegó su fecha ni porque alguien lo diga: pasa por dos pasos y dos personas.

`Pendiente / En Progreso` → **`Reportado`** (lo hace el responsable) → **`Cumplido`** = *verificado* (lo hace presidencia). Si presidencia no lo acepta, `rechazar-reporte` lo devuelve a `En Progreso` con un motivo.

| Acción | Endpoint | Quién |
|---|---|---|
| Reportar | `POST /reuniones/:id/acuerdos/:acuerdoId/reportar` | El responsable; presidenta, vicepresidente y admin en su nombre |
| Verificar | `POST …/verificar` | presidenta, vicepresidente y admin; **nunca su propio acuerdo** (la administración técnica queda exenta para no bloquear al Centro) |
| Rechazar el reporte | `POST …/rechazar-reporte` (pide `motivo`) | Igual que verificar |

| # | Decisión | Por qué |
|---|---|---|
| 13 | **`PATCH` ya no puede fijar `Reportado` ni `Cumplido`** (solo `Pendiente`, `En Progreso`, `Cancelado`) y un acuerdo reportado o verificado no cambia de texto, responsable ni plazo | Si la edición normal pudiera cerrar un acuerdo, la verificación sería decorativa; y reescribir lo verificado borraría la evidencia |
| 14 | **Las transiciones son atómicas** (`UPDATE … WHERE status = esperado`) | Dos clics o dos personas a la vez no pueden pisarse: una gana y la otra recibe `409` |
| 15 | **Quién y cuándo reportó y verificó** queda en `agreements` (`reported_at/by`, `verified_at/by`, `report_note`); el motivo de un rechazo, en la auditoría | El informe de la próxima reunión necesita saber quién confirmó cada cosa |
| 16 | **Cumplimiento = verificados ÷ evaluables.** Evaluable: no cancelado y (plazo vencido, o ya reportado o verificado). Un acuerdo sin plazo ni reporte aún no se evalúa | Los que todavía no vencen no pueden bajar el porcentaje; un acuerdo reportado sin verificar no lo sube |
| 17 | **Los `Cumplido` anteriores a esta función** no tienen `verified_by` | Se tratan como cumplidos (ya estaban cerrados); los nuevos siempre llevan verificador |

### Privacidad (Ley 29733)

- Al modelo viajan solo las notas, los **nombres** de los integrantes de la Presidencia y las fechas: nunca ids, correos, teléfonos ni documentos.
- `assistant_runs` guarda cifras (tokens, costo, duración, aceptados/editados/descartados) y **no** el texto de las notas ni de los acuerdos.
- La auditoría registra quién analizó qué reunión y cuándo, no el contenido. Los errores del proveedor se registran solo con su estado HTTP y el id de la petición.
- Las notas las procesa un tercero (Anthropic): informarlo en el aviso de privacidad y revisar los términos de datos del proveedor antes de usar datos reales.
- Las notas se tratan como datos, no como instrucciones (el prompt lo indica y la etiqueta de cierre se neutraliza), y la salida solo puede ser un borrador validado: una inyección no puede crear nada por sí sola.

### Control de gasto

Antes de llamar al modelo se comprueba, en este orden: asistente activo y con clave, tamaño de la minuta, alcance de la reunión, **cuota diaria** por usuario y
**tope mensual** de gasto estimado (suma de `assistant_runs`; los intentos fallidos cuentan para la cuota). Si el modelo llegó a responder pero la respuesta no sirvió (formato inválido, rechazo, cupo agotado), esos tokens ya se cobraron: el error los lleva (`usoDelError`) y se registran con su costo, así el tope no subestima el gasto. `0` en el tope bloquea el asistente.
Con un modelo desconocido el costo se estima con el precio más alto conocido para que el tope falle hacia lo seguro.

### Evaluación

`pnpm run asistente:eval` ejecuta 10 casos sintéticos (apodos, dos "Ana", fechas relativas, chat informal, inyección de instrucciones, notas sin acuerdos…) y mide:

| Métrica | Qué responde |
|---|---|
| **Completitud** | Qué fracción de los acuerdos reales quedó correcta de punta a punta (texto, responsable y plazo): la más cercana a «lo que no habrá que corregir» |
| Cobertura / precisión | Cuántos acuerdos reales encontró / cuántos de los propuestos eran reales |
| Responsable y plazo correctos | Acierto sobre los acuerdos hallados |
| Invención | Acuerdos propuestos que no existían |

Se reporta una lectura **estricta** (el texto debe parecerse) y otra **asistida** (también se empareja por responsable, porque la IA parafrasea); ambas se publican
siempre. `--reevaluar <informe>` re-puntúa un informe guardado sin gastar. Sin `--si` solo muestra el costo estimado. Úsala al cambiar de modelo o de prompt (`infrastructure/prompt.ts`) y compara modelos por calidad y costo. La utilidad
real en uso se mide con `assistant_runs`: la proporción de propuestas aceptadas sin cambios, editadas y descartadas.

### Pasarelas de terceros

Con `ANTHROPIC_BASE_URL` apuntando a un intermediario (reventa de acceso a modelos), el asistente funciona en **modo JSON**: pide el JSON dentro del prompt
y lo valida con el mismo esquema, porque una pasarela puede ignorar la salida estructurada. Es solo para pruebas con datos sintéticos: el intermediario ve
todo lo que se le envía, puede inyectar contenido propio (en una prueba contó ~2.500 tokens ocultos de más por llamada), cambiar el modelo real o cerrar,
y no ofrece contrato de datos. Con datos reales del Centro debe usarse la API oficial. Al arrancar se registra una advertencia con el servidor configurado.

### Qué falta

- Medir la utilidad del chat (preguntas resueltas vs. «no lo sé»): hoy solo se registran cifras de uso, no el contenido.
- **Envío automático** de los recordatorios (correo, Google Calendar o WhatsApp): hoy se muestran en el sistema y se copian. Enviarlos sin que nadie abra la
  aplicación exige un proceso programado y una instancia siempre activa.
- **Agente de seguimiento con herramientas** (revisar el estado de las tareas y redactar el aviso de cada persona): se construiría sobre el mismo puerto y
  solo con herramientas de lectura y «proponer».
- Ampliar los casos de evaluación con minutas anonimizadas del Centro, con consentimiento.
