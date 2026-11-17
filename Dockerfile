# Imagen de producción de la API. Compila en una etapa y deja solo lo necesario para ejecutar.
FROM node:22-alpine AS base
RUN npm install -g pnpm@12.8.1
WORKDIR /app

FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
RUN pnpm run build

FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --prod

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY drizzle ./drizzle
USER node
EXPOSE 4001
# Migra la base y arranca. Render inyecta PORT; la API escucha en 0.0.0.0.
CMD ["sh", "-c", "node dist/database/migrate.js && node dist/main.js"]
