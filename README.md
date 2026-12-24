[![Quality gate status](https://sonarcloud.io/api/project_badges/measure?project=kflue_Domusmea&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=kflue_Domusmea)

# Domusmea

lat. for my home. A home management software for home owners. This project uses AI.

## First sign-in

Open Domusmea on the machine it runs on and sign in with `admin` / `admin`. You are then asked to
choose your own username and password; afterwards only those work. To do the first sign-in from
another device, start the server with `ALLOW_REMOTE_SETUP=true`.

Change your password, see recent sign-ins or sign out on all devices under **Settings → Sign-in and
security**.

Forgot your password? Stop the server and run `npm run reset-login` in `Domusmea/` (after
`npm run build`). This resets the sign-in to `admin` / `admin` and keeps all your data.

## Backup and export

Under **Settings → Backup and data export**, users with settings write access can download an
encrypted `.dmbackup` snapshot (up to 64 MiB). Choose a unique passphrase of at least 12 characters
and store it separately; a lost passphrase cannot be recovered. Restoring replaces all current data
and signs out every device. The backup is checked for integrity, foreign keys and schema compatibility
before a single transaction replaces the data.

The JSON export contains items, journal entries, subscriptions and utility bills. It excludes
accounts, roles, sessions, sign-ins and email settings. Backups are currently created on demand;
automatic schedules and external storage are not included yet.
