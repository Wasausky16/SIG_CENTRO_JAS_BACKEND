## Qué cambia
<!-- Una o dos frases. -->

## Por qué
<!-- Problema que resuelve o requisito del que viene (RF-xx, hallazgo, etc.). -->

## Cómo se probó
- [ ] `pnpm run lint`, `pnpm run typecheck`, `pnpm test`, `pnpm run build`
- [ ] Prueba nueva o de regresión
- [ ] Permisos: sin sesión 401 / rol no permitido 403 / permitido 2xx (si toca endpoints)

## Checklist
- [ ] Rama creada desde `dev` y PR hacia `dev`
- [ ] Migración generada con `db:generate` (si cambia el esquema)
- [ ] `openapi/openapi.json` actualizado (si cambia el contrato)
- [ ] Variables nuevas en `.env.example` y README
- [ ] Sin datos personales reales en código, tests ni logs
