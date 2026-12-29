---
name: security-review
description: Review a branch or the whole main branch for security issues in the Node.js API, Angular frontend, and deployment config. Use when asked for a security review, audit, or hardening pass of Domusmea.
---

# Security review

Review `$ARGUMENTS` (default: the `main` branch) for security issues. Report findings as severity,
`file:line`, attack scenario, and fix. Do not edit files unless asked.

## Scope and method

1. **Identify the scope.** If `$ARGUMENTS` names a branch, review `git diff main...<branch>` plus
   uncommitted changes. If it says "main" or is empty, review the whole codebase on `main`. Read
   surrounding code to confirm every finding; never report anything you have not traced.
2. **Map the attack surface first.** List the entry points (Express routers in
   `Domusmea/src/server/`, the SSR handler in `server.ts`), the data stores (SQLite via
   `node:sqlite`), file upload/download paths, and the deployment config (`Dockerfile`,
   `docker-compose.yml`, `.env.example`).
3. **Sweep for secrets.** Grep for hardcoded passwords, tokens, API keys and credentials in source,
   config and CI files. Confirm `.env` and secrets are gitignored.

## Checklist (priority order)

1. **Authorization**: every endpoint behind `requireSession` also has `requirePermissions` with the
   right read/write permission; no IDOR via IDs in path/query/body; role checks on admin-only actions
   (user management, role changes, last-owner protection).
2. **Authentication and sessions**: password hashing algorithm and cost, timing-safe comparison,
   decoy hash for unknown users, login throttling (per-user and per-IP), session token entropy and
   storage (hashed, not plaintext), cookie flags (`HttpOnly`, `SameSite=Strict`, `Secure` on HTTPS),
   session expiry and renewal.
3. **CSRF and host validation**: `Sec-Fetch-Site`/`Origin` checks on state-changing requests, Host
   header allowlist (DNS rebinding), allowed origins behind proxies.
4. **Input handling**: Zod (or equivalent) validation at every API boundary, SQL injection via
   prepared statements only, control-character rejection in text fields, path traversal on file
   names, mass assignment.
5. **File uploads/documents**: media-type allowlist, size limits enforced both in the parser and the
   repository, encrypted storage, safe download headers (`Content-Disposition`, `Cache-Control:
   no-store`), no user-controlled storage paths.
6. **Encryption at rest**: sensitive fields (usernames, password hashes, session tokens, sign-in
   addresses, SMTP password, document names/contents) encrypted with AES-256-GCM and context-bound
   AAD; blind indices for lookups; key from `SETTINGS_KEY` required at startup, never logged.
7. **Data exposure**: API responses and logs must not leak other users' data, secrets, stack traces
   or PII; error messages sanitized (no SMTP banner leaking for port probing); exports marked as
   confidential.
8. **Frontend**: no `bypassSecurityTrust*` or `innerHTML` with untrusted data in production code;
   no tokens in `localStorage`; open-redirect protection on `returnUrl`; route guards match the
   API's permission checks.
9. **Security headers**: CSP (not just `frame-ancestors`), `X-Content-Type-Options`,
   `X-Frame-Options`, `Referrer-Policy`, HSTS on HTTPS, `x-powered-by` disabled.
10. **Deployment**: Docker container runs as non-root, no secrets in image layers, healthcheck
    does not expose internals, `docker-compose.yml` requires `SETTINGS_KEY`, restart policy sane.
11. **Dependencies**: check `package.json` for known-vulnerable versions; note Dependabot alerts.

## Report format

Group findings by severity (critical / high / medium / low / informational). Each finding:
severity, `file:line`, the concrete attack scenario, and the recommended fix. End with a short
summary table of all findings. If nothing survives verification, say so plainly.
