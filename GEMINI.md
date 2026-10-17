# GEMINI.md

Las instrucciones de este repositorio viven en un único archivo para no duplicar la verdad.

@./AGENTS.md

## Específico de Gemini / Antigravity
- Trabaja en tu propia rama `agent/gemini/<tarea>` (idealmente en un *worktree*): `git worktree add ../_worktrees/backend-gemini-<tarea> -b agent/gemini/<tarea> dev`.
- Para verificar contra el frontend, levanta esta API (`pnpm run start:dev`) y usa `http://localhost:4001/docs`.
- Si usas el navegador integrado, las credenciales de prueba se crean con `pnpm run auth:create-admin`; nunca las pegues en issues, PRs ni capturas.
