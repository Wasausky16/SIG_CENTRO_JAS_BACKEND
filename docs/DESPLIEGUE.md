# Despliegue

Dos entornos, cada uno con su rama. Un push a la rama despliega solo.

```
feat/xxx ──PR──▶ dev ──PR──▶ main
                  │           │
               STAGING    PRODUCCIÓN
```

| Pieza | Staging (rama `dev`) | Producción (rama `main`) |
|---|---|---|
| API | Render `sig-jas-api-staging` | Render `sig-jas-api` |
| Base de datos | Neon, rama `staging` | Neon, rama `main` |
| Frontend | Vercel, URL de *preview* de `dev` | Vercel, dominio de producción |

Las fotos y documentos de asistencia se guardan en la base (`ARCHIVOS_ALMACEN=postgres`), así que sobreviven a los reinicios de Render. Se respaldan junto con la base.

## Primera vez

1. **Neon** (neon.tech): crear el proyecto con la cuenta de la empresa. Copiar la cadena de conexión **directa** (sin `-pooler`) de cada rama; debe terminar en `?sslmode=require`. Crear una rama `staging` aparte de `main`.
2. **Render** (render.com): *New → Blueprint*, elegir este repositorio. Crea los dos servicios de `render.yaml`. En cada uno completar:
   - `DATABASE_URL`: la cadena de Neon de su entorno.
   - `APP_PUBLIC_URL`: la URL del propio servicio (`https://….onrender.com`).
   - `CORS_ORIGINS` y `FRONTEND_URL`: la URL del frontend de ese entorno.
   - `SESSION_SECRET`, `APP_ENCRYPTION_KEY` y `DOCUMENT_PEPPER` las genera Render. **Guardar una copia**: perder `APP_ENCRYPTION_KEY` o `DOCUMENT_PEPPER` deja ilegibles los datos cifrados.
3. Con la API arriba, crear el administrador desde un equipo con acceso a la base de ese entorno:
   `DATABASE_URL=<cadena de Neon> pnpm run db:seed:estructura && pnpm run db:seed:cargos && pnpm run auth:create-admin`.
4. En el frontend (Vercel), apuntar `NUXT_API_PROXY_TARGET` a la API de cada entorno (ver el README del frontend).

## Cada cambio

1. PR de la rama de trabajo hacia `dev` → se despliega en staging al fusionar.
2. Probar en staging.
3. PR `dev` → `main` con *merge commit* y etiqueta `vX.Y.Z` → se despliega en producción.

Las migraciones de Drizzle se aplican solas al arrancar (`node dist/database/migrate.js`). Una migración que falla impide arrancar la versión nueva y Render deja la anterior en servicio.

## Límites del plan gratuito

- Render duerme el servicio tras ~15 minutos sin tráfico; la primera petición tarda de 30 a 60 s.
- Neon gratuito tiene ~0,5 GB por proyecto.
- Verificar los límites vigentes en cada sitio antes de crear las cuentas.
