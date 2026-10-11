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
| **Base de datos** | `database/` | Definición única de tablas y conexión | `schema.ts` |
| **Configuración** | `config/` | Variables de entorno validadas | `env.ts` |
| **Común** | `common/` | Piezas compartidas: errores, guardias | `RequireAuthGuard` |

Regla de dependencia (la única que hay que recordar): **las flechas apuntan hacia el centro**.

```
 HTTP ──► presentation ──► application ──► domain
                               │
                               ▼ (puerto)
                         infrastructure ──► PostgreSQL / Trello / Google
```

El dominio no importa nada de NestJS ni de la BD. Por eso las reglas se prueban rápido y,
si cambia Trello o la base de datos, solo se reemplaza un adaptador.

## 4. Cómo agregar un módulo nuevo (por ejemplo, `voluntarios`)

1. Copia la carpeta `src/modules/estacas` como `src/modules/voluntarios`.
2. Cambia nombres: entidad, puerto, casos de uso, controlador.
3. Si necesita tabla: edita `src/database/schema.ts` y ejecuta `npm run db:generate`.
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

Lo que el esqueleto ya aplica, y por qué importa para la Ley 29733:

- Endpoints protegidos **fallan cerrado** (401 hasta que exista la guardia real).
- Entrada validada con zod en el borde (inyección, A03).
- Cabeceras de seguridad (helmet) y límite de peticiones.
- CORS solo para los orígenes configurados.
- Secretos solo por variables de entorno validadas; nunca en el código.

Pendiente (ver README, "Estado"): autenticación y roles, alcance por Estaca, cifrado de DNI, enmascarado
por rol, auditoría de lecturas, derechos ARCO y consentimiento.

## 9. Decisiones registradas

| # | Decisión | Alternativas descartadas |
|---|---|---|
| 1 | Backend y frontend en repos separados | Un solo paquete fullstack |
| 2 | Monolito modular | Microservicios, SOA |
| 3 | NestJS + Fastify | Express, Hono, Nitro suelto |
| 4 | PostgreSQL + Drizzle | MongoDB, Firestore, Prisma, TypeORM |
| 5 | Contrato OpenAPI generado desde zod | Tipos duplicados a mano |
| 6 | Capas con puertos solo donde hay reglas o integraciones | Clean Architecture total en todo |
