[![Quality gate status](https://sonarcloud.io/api/project_badges/measure?project=kflue_Domusmea&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=kflue_Domusmea)

# Domusmea

lat. for my home. A home management software for home owners. This project uses AI.

## Required encryption key

Set `SETTINGS_KEY` to 32 random bytes encoded as base64 before starting Domusmea, for example with
`openssl rand -base64 32`. The server refuses to start without a valid key. Store the key separately
from the database and from shared-data exports. Existing plaintext credentials and sensitive settings
are encrypted on first repository use after the key has been configured.

## First sign-in

Open Domusmea on the machine it runs on and sign in with `admin` / `admin`. You are then asked to
choose your own username and password; afterwards only those work. To do the first sign-in from
another device, start the server with `ALLOW_REMOTE_SETUP=true`.

Change your password, see recent sign-ins or sign out on all devices under **Settings → Sign-in and
security**.

Forgot your password? Stop the server and run `npm run reset-login` in `Domusmea/` (after
`npm run build`). This resets the owner sign-in to `admin` / `admin` and keeps the shared data.

## Users and data protection

Under **Settings → Users and access**, an Owner can add Member and Viewer accounts, change roles and
delete users. New users receive a temporary password through a separate secure channel and must
choose their own credentials at the first sign-in. All users work on the same items, documents,
journal entries, subscriptions and utility data; roles limit their permissions.

Usernames, scrypt password hashes, session verifiers, sign-in addresses, sensitive email settings,
document names and document contents are encrypted field by field inside SQLite. Login and session
lookup use keyed blind indices. Other shared building information and statistics remain unencrypted
application data.

## Digital house file

**House file** stores PDF, PNG, JPEG and WebP documents up to 10 MiB each. Documents can be linked to
an appliance, building part and journal entry, searched, downloaded and deleted. Owner and Member
accounts can upload and delete; Viewer accounts have read and download access. Deleting a linked item
or journal entry keeps the document and removes only that link.

## Shared-data export and restore

**Settings → Shared data export and restore** exchanges items, journal entries, subscriptions,
utility bills and documents as versioned JSON. Current exports include decrypted base64 document
contents for transport, so the export file must be protected as confidential data. Export requires
both settings and document read permission; restore requires both write permissions. User accounts,
roles, sessions, sign-ins and email settings are excluded. Restoring replaces the shared collections
in one transaction, re-encrypts included documents and keeps every user and the current session
intact. Older exports without a document collection preserve existing documents and clear only links
whose targets no longer exist.

The UI accepts shared-data files up to 32 MiB; the HTTP parser allows a 36 MiB JSON envelope. Neither
limit is a SQLite database-size limit. Large document collections may need chunked export in a future
version. This is not a complete disaster-recovery backup for accounts, settings or the encryption
key; those need a separate operational backup procedure.
