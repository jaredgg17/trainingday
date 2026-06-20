# ============================================================
# Base: dependencias + código fuente
# ============================================================
FROM node:20-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .

# ============================================================
# Desarrollo (docker-compose: target dev)
# ============================================================
FROM base AS dev
ENV NODE_ENV=development
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ============================================================
# Build de producción (genera la salida standalone)
# ============================================================
FROM base AS builder
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
# Placeholder: el cliente de Groq se instancia al importar las rutas durante el
# build y exige una clave. No es un secreto real ni se usa en tiempo de ejecución.
ENV GROQ_API_KEY=build-time-placeholder
RUN npm run build

# ============================================================
# Runtime de producción: imagen mínima con la salida standalone
# ============================================================
FROM node:20-alpine AS prod
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000

# Ejecutar como usuario sin privilegios
RUN addgroup -S nodejs && adduser -S nextjs -G nodejs

# Copiar sólo lo necesario del build standalone
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000
# next build (output: 'standalone') emite server.js
CMD ["node", "server.js"]
