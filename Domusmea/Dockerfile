# syntax=docker/dockerfile:1

# Build stage: compile the Angular SSR application
FROM node:24-bookworm-slim AS build
WORKDIR /app

# Install dependencies first for better layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy source and build
COPY . .
RUN npm run build

# Production stage: run the built Express server
FROM node:24-bookworm-slim AS production
WORKDIR /app

# Copy only the built output and production dependencies
COPY --from=build /app/dist/Domusmea ./dist/Domusmea
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json ./package-lock.json

# Install only production dependencies
RUN npm ci --omit=dev

# Create data directory for SQLite and a non-root user to run the server
RUN mkdir -p /app/data \
    && groupadd -r app \
    && useradd -r -g app -d /app app \
    && chown -R app:app /app

# Environment defaults (overridable at runtime)
ENV NODE_ENV=production \
    PORT=4000 \
    HOST=0.0.0.0 \
    DB_PATH=/app/data/domusmea.db

EXPOSE 4000

USER app

# Run the SSR server
CMD ["node", "dist/Domusmea/server/server.mjs"]
