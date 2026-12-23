# ADR 0018: Containerization with Docker

- Status: accepted
- Date: 2026-10-26

## Context

Domusmea is an Angular SSR application with an Express backend and SQLite storage. Running it
requires Node.js 24, npm dependencies, and a build step. Deploying it on a server or sharing it
with others means reproducing that environment manually.

## Decision

Ship a `Dockerfile` in `Domusmea/` and a `docker-compose.yml` at the repository root. The image
is a multi-stage build: the first stage compiles the Angular application, the second runs the
built Express server with only production dependencies. SQLite data lives in a named Docker
volume mounted at `/app/data`.

Runtime configuration comes from environment variables (see the table in
[../README.md](../README.md)), templated through a `.env` file (template: `.env.example`).

## Consequences

- `docker compose up -d` builds and starts the application on the port set in `.env`.
- The SQLite database persists in the `domusmea-data` volume across container restarts.
- `HOST` defaults to `0.0.0.0` inside the container so the app is reachable from the host;
  the host allowlist (ADR 0005) still applies to `/api`.
- The devcontainer workflow is unchanged; Docker files are for deployment, not development.
