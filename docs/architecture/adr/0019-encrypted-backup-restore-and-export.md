# ADR 0019: Encrypted backup, transactional restore and portable export

- Status: accepted
- Date: 2026-12-24

## Context

The Docker volume preserves the SQLite database across container restarts, but does not protect
against accidental deletion, a defective update or loss of the volume. A backup contains household
data as well as password hashes, session token hashes and the encrypted SMTP password, so downloading
it without protection would create a new security risk. Restoring also has to be safe while the
Express application and its repositories keep using one SQLite connection.

## Decision

- **Location and permissions**: Settings contains **Backup and data export**. The API lives at
  `/api/settings/backup`. `settings:read` allows the portable export; `settings:write` is required
  for encrypted download and restore. Existing session, host and same-origin checks apply.
- **Consistent snapshots**: `VACUUM INTO` writes a consistent SQLite snapshot, including committed
  WAL content, to a temporary file. Manual download and restore are limited to 64 MiB. Automatic
  schedules and external storage are deliberately left for a later iteration.
- **Encryption**: The `.dmbackup` format has a `DOMUSMEA` magic value and version 1. A random 16-byte
  salt and 12-byte IV are generated per backup. scrypt (`N = 16384`, `r = 8`, `p = 1`) derives a
  32-byte key from a user passphrase of 12–256 characters; AES-256-GCM authenticates the format and
  encrypts the snapshot. The passphrase is independent of `SETTINGS_KEY` and cannot be recovered.
- **Download**: `POST /download` accepts the passphrase in a small JSON body rather than a URL and
  returns an octet stream with `Cache-Control: no-store` and an attachment filename.
- **Concurrency**: Download and restore share one per-process operation slot. A parallel request gets
  HTTP 429 `backup-busy` instead of starting more memory- and CPU-intensive scrypt work.
- **Restore**: `POST /restore` accepts base64 data, the passphrase and the exact confirmation
  `RESTORE`. The decrypted file must have a SQLite header and is written with mode `0600` in a
  temporary directory. Domusmea applies pending migrations to that copy, then checks SQLite
  integrity, foreign keys and equality of table/column names with the current schema.
- **Atomic replacement**: The validated copy is attached to the open connection. With foreign keys
  temporarily disabled, one transaction deletes and reinserts every application table and runs
  `PRAGMA main.foreign_key_check` before commit. Any failure rolls back the transaction; the
  attachment is removed and foreign-key enforcement is re-enabled. The server does not restart and
  existing repositories keep their connection.
- **Sessions**: A full restore replaces users and sessions too. The server clears the current session
  cookie after success. The UI forgets the old user and opens `/login?restored=true`, which explains
  that an account from the restored backup must be used.
- **Portable export**: `GET /export` downloads JSON containing items, journal entries, subscriptions
  and utility entries with `format: domusmea-portable-data` and `version: 1`. Accounts, roles,
  sessions, sign-ins and email settings are excluded. This iteration is export-only; the encrypted
  SQLite backup is the restore format.

## Consequences

- Users must store the backup passphrase separately. Losing it makes that backup unrecoverable.
- A full backup must be protected like the database itself: it contains offline-verifiable password
  hashes and encrypted application secrets.
- Restoring a backup created with a different `SETTINGS_KEY` can make the restored SMTP password
  undecryptable; the SMTP password can then be entered again in Settings.
- The 64 MiB limit keeps request memory bounded, but large installations will need streamed or
  multipart transfers and external backup storage later.
- scrypt deliberately makes each download and restore comparatively expensive; both routes require
  an authenticated settings writer and are not intended for frequent automated calls.
