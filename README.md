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
journal entries, maintenance tasks, meter readings, investment goals, reserve contributions,
subscriptions and utility data; roles limit their permissions.

Usernames, scrypt password hashes, session verifiers, sign-in addresses, sensitive email settings,
document names and document contents are encrypted field by field inside SQLite. Login and session
lookup use keyed blind indices. Other shared building information and statistics remain unencrypted
application data.

## Digital house file

**House file** stores PDF, PNG, JPEG and WebP documents up to 10 MiB each. Documents can be linked to
an appliance, building part and journal entry, searched, downloaded and deleted. Owner and Member
accounts can upload and delete; Viewer accounts have read and download access. Deleting a linked item
or journal entry keeps the document and removes only that link.

## Maintenance planner

**Maintenance planner** manages recurring service, inspections and cleaning with intervals from 1 to
120 calendar months. Tasks can be linked to an appliance or building part, paused and marked complete
with an optional completion date. The list shows overdue, due-today, due-soon and scheduled statuses.
Completion preserves the recurring schedule and catches up missed periods; deleting an item keeps the
task but removes its item link. Owner and Member accounts can manage tasks, while Viewer accounts have
read-only access. E-mail reminders are not part of this feature.

## Meter insights

**Meter insights** stores cumulative electricity, water and waste water readings, one per commodity
and date. Consecutive readings provide consumption and daily averages across different interval
lengths. Forecasts use the median of up to six valid daily rates for 30-day and annual baselines;
they are not seasonal predictions or billed amounts. Usage above 150% or below 50% of the earlier
median is flagged after at least three baseline periods, and meter decreases are always highlighted.
Owner and Member accounts can manage readings; Viewer accounts have read-only access.

## Investment and reserve planner

**Investments & reserves** plans major purchases separately from actual item acquisitions. Each goal
has an estimated cost, target date and optional item link; dated contributions record the reserve
built so far. The planner shows saved and remaining amounts, progress, and a monthly reserve
calculated as the remaining amount divided by the nonnegative calendar months left, rounded up.
Overdue goals
show the full remainder as a catch-up reserve. Targets within six months are due soon, and fully
funded goals take precedence over overdue status. These planning records do not add capex to the
finance dashboard, so actual item purchases are not counted twice. Owner and Member accounts can
manage goals and contributions; Viewer accounts have read-only access.

## Shared-data export and restore

**Settings → Shared data export and restore** exchanges items, journal entries, maintenance tasks,
meter readings, investment goals, reserve contributions, subscriptions, utility bills and documents
as versioned JSON. Current exports include decrypted base64 document contents for transport, so the
export file must be protected as confidential data. Export requires both settings and document read
permission; restore requires both write permissions. User accounts, roles, sessions, sign-ins and
email settings are excluded. Restoring replaces the included shared collections in one transaction,
re-encrypts included documents and keeps every user and the current session intact. Older exports
without a document, maintenance, meter-reading, investment-goal or reserve-contribution collection
preserve those existing records and clear only links whose targets no longer exist. Goal and
contribution collections are handled independently.

The UI accepts shared-data files up to 32 MiB; the HTTP parser allows a 36 MiB JSON envelope. Neither
limit is a SQLite database-size limit. Large document collections may need chunked export in a future
version. This is not a complete disaster-recovery backup for accounts, settings or the encryption
key; those need a separate operational backup procedure.
