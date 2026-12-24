# ADR 0019: Field-level protection, multiple users and shared-data restore

- Status: accepted
- Date: 2026-12-24
- Supersedes the single-owner premise of [ADR 0007](0007-login-and-roles.md) and replaces the
  rejected whole-database backup draft previously associated with this number.
- Amended by [ADR 0020](0020-encrypted-house-file-documents.md): document names and contents are
  encrypted, current exports include documents, and older exports without them remain supported.

## Context

Several people need access to the same household data with different permissions. A backup or
restore must not exchange their accounts or sign them out. The SQLite file itself remains a normal
SQLite file: shared building information and statistics do not require encryption, while credentials
and operational secrets need protection inside the database.

Encrypting the complete database with a user's passphrase would couple shared data to one person and
would not protect sensitive fields during normal online use. It is therefore rejected.

## Decision

- **Data classification**: items, journal entries, subscriptions, utility bills and derived
  statistics remain shared, unencrypted application data. Usernames, password hashes, session
  verifiers, sign-in addresses and sensitive email settings are protected field by field.
- **Required key**: `SETTINGS_KEY` must contain 32 random bytes encoded as base64. The server refuses
  to start without a valid key. The key must be stored separately from the SQLite file and from
  shared-data exports.
- **Field encryption**: sensitive values use AES-256-GCM with a random IV and a context binding them
  to their purpose. Passwords remain one-way scrypt hashes; those hashes are then encrypted. Plaintext
  passwords are never stored or made reversible.
- **Lookup indices**: login and session lookup use keyed HMAC-SHA256 blind indices derived with a
  separate HKDF info value. Usernames are normalized before indexing. Session lookup indexes the
  SHA-256 token verifier, so existing sessions can be migrated without knowing their raw tokens.
- **Existing data**: migration 9 adds lookup and setup columns and the new roles. Repository
  initialization transactionally encrypts existing plaintext credentials, session verifiers, sign-in
  addresses and email fields. A missing or wrong key fails closed rather than falling back to
  plaintext.
- **Email settings**: SMTP host, username, sender and recipients are encrypted in addition to the
  SMTP password introduced by ADR 0006. The existing password format and server-binding context stay
  compatible.
- **Multiple users**: shared feature tables have no owner column. Owner, Member and Viewer roles are
  seeded; `users:manage` is reserved for Owner. Owners can create users with a temporary password,
  change roles and delete users. Self-lockout and removal of the last Owner are rejected.
- **First sign-in**: invited users must replace their temporary credentials through the existing
  setup flow. The local-only restriction applies only to the public default account, marked by
  `setup_local_only`, not to invited users.
- **Shared-data export**: `GET /api/settings/shared-data/export` returns versioned JSON with items,
  journal entries, subscriptions and utility entries. Accounts, roles, sessions, sign-ins and email
  settings are excluded.
- **Shared-data restore**: `POST /api/settings/shared-data/restore` validates the complete document
  and references, then replaces only the six shared tables in one transaction. Security tables are
  not deleted or inserted, and the current session remains valid. Existing warranty and cancellation
  notification markers are preserved where possible. The UI rejects files over 32 MiB and the HTTP
  parser accepts a 36 MiB JSON envelope; neither limit is a SQLite database-size limit.

## Consequences

- Existing installations must configure `SETTINGS_KEY` before upgrading. Once configured, existing
  plaintext values are migrated on first repository use. Back up the key separately and do not lose
  it; encrypted values cannot be read with a different key.
- Key rotation requires a dedicated re-encryption and blind-index migration. It is not implemented by
  this ADR.
- Shared-data export is not a disaster-recovery backup for accounts, roles, sessions or email
  settings. A separate operational backup procedure is still required for those tables and for the
  key.
- Shared building data is intentionally readable in SQLite and in JSON exports. Users must protect
  exports according to their own sensitivity requirements.
- The current single-writer deployment assumption remains. Multi-instance writes would need a shared
  maintenance and migration lock.
