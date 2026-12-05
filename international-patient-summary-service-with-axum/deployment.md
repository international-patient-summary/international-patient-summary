# Deploying the service

For an operator putting the service in front of real documents. What it does is in
[spec/index.md](spec/index.md); this says what you must provide and in what order.
Retention, erasure and recovery objectives are **not decided yet**
([tasks.md](tasks.md) P5-T2), so settle them for your deployment before storing
anyone's record.

## Before you start

- **Access is by role, not by record.** Anyone allowed to read can list and read every
  stored document (service P3-T4 is open). Do not share one service between people who
  must not see each other's records.
- You provide: Postgres, an identity provider (Keycloak or a PASETO issuer), a TLS
  reverse proxy, secret storage, backups and monitoring. The service provides none.

## 1. Database

Use two roles: an owner that runs migrations, and a login for the service that can
only do what the service does. After migrating, as the owner:

```sql
CREATE ROLE ips_app LOGIN PASSWORD '…';
GRANT SELECT, INSERT, DELETE ON ips_documents TO ips_app;
GRANT INSERT ON ips_access_log TO ips_app;      -- it can add to the log, never change it
GRANT SELECT ON _sqlx_migrations TO ips_app;    -- readiness checks for pending migrations
```

A new migration may need new grants: read it before applying it.

The documents are not encrypted by the service. Encrypt the database's disks and
backups.

Give the service its address in a file (`DB_URL_FILE`), not in the environment. In
production, a database that is not on loopback must be named with `sslmode` of
`require`, `verify-ca` or `verify-full`, or the command stops. `require` encrypts but
does not check who answered: prefer `verify-full` with your CA (`sslrootcert`), and
confirm that it connects. Never set `DB_ALLOW_INSECURE`.

## 2. Authentication

Configure Keycloak, PASETO, or both (README "Authentication"; spec §6.1 and §7).
Without one, `start` refuses to run in production.

- Keycloak: `IPS_KEYCLOAK_URL` (`https`), `IPS_KEYCLOAK_REALM`,
  `IPS_KEYCLOAK_AUDIENCES`. Make your own realm and users. **Never import
  [`keycloak/ips-realm.json`](keycloak/ips-realm.json)**: its passwords are published.
- PASETO: `IPS_PASETO_KEYS_FILE`, `IPS_PASETO_ISSUER`, `IPS_PASETO_AUDIENCE`. **Never
  use the `development_paseto` key**: anyone can sign with it.
- Grant the least role: `ips-reader`, `ips-writer`, `ips-admin` (only `admin` deletes).

## 3. TLS and the proxy

The service speaks plain HTTP. Keep port 1241 reachable only from your proxy.

- Terminate TLS at the proxy (README "Key exchange").
- Allow request bodies of 10 MiB; some proxies stop far lower.
- Do not log the `Authorization` header, bodies or query strings.
- Put rate limiting here.
- Keep `/_health/*`, which needs no token, off the public side.
- Set `CORS_ALLOWED_ORIGINS` to the exact origin of your viewer, built with the
  service's address (viewer README).

## 4. First start and upgrades

Production does not migrate on boot (`DB_AUTO_MIGRATE` is `false`). Use the same
image for each step:

```sh
ips-service check        # effective settings, secrets redacted; stops on a bad one
ips-service db migrate   # as the owner role
ips-service db status    # every line "applied"
ips-service start        # as ips_app
ips-service health --ready
```

The image sets no `APP_ENV`, so it is production. Readiness fails while a migration
is pending, and, with Keycloak, until the realm's keys are fetched.

To upgrade: back up, read the new migrations, `db migrate`, then replace the service.
`db down`, `db reset` and `db truncate` refuse to run in production, so the way back
from a bad migration is your backup. A migration that tightens the document
constraint fails while a stored row breaks it, and is not applied.

## 5. Backup and restore

Both tables must be backed up together: the documents, and the access log.

```sh
pg_dump --format=custom --file=ips.dump "$OWNER_URL"
createdb ips_restored                                   # roles are not in the dump: create them first
pg_restore --exit-on-error --dbname=ips_restored ips.dump
```

Then check the restored copy: `db status` shows every migration applied, the row
counts of both tables match, and the service reads a known test document from it.

- A dump holds whole patient records. Encrypt it, restrict it, and give it an expiry.
- Deleting a document through the API does not remove it from backups.
- Restoring an old backup brings back documents deleted since. The restored access log
  stops at the backup too, so it cannot tell you which: keep a copy of later
  `delete` rows of `ips_access_log` outside the database, and delete those documents
  again before serving.
- `pg_dump` is a snapshot. If you cannot lose what came after it, use continuous
  archiving (point-in-time recovery).
- Rehearse the restore on a schedule.

## 6. Watching it

- Logs are JSON in production and carry document ids, never content (spec S-SAFE-2).
  Alert on `auth_refused` warnings and on errors.
- `ips_access_log` records who touched which id. Decide who reads it and how long it
  is kept; nothing prunes it.

## Checklist

- [ ] Retention, erasure and recovery objectives are decided.
- [ ] Everyone who can read may see every stored document.
- [ ] Own realm or issuer; no published password or development key.
- [ ] TLS at the proxy and to Postgres; port 1241 not public.
- [ ] The service runs as the restricted database role.
- [ ] Disks and backups are encrypted, and a restore has been rehearsed.
