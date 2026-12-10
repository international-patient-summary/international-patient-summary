# Running the service on your own computer

For keeping your own real records (and family members', if you choose). What the
service does is in [spec/index.md](spec/index.md); this says what to set up. It
listens only on this computer and has one owner, you. It is not for sharing with
other people or putting on a network.

**Not decided yet** ([tasks.md](tasks.md) P5-T2): how long to keep documents and the
access log, and how much you can afford to lose. Choose for yourself before you rely
on it.

## 1. The computer

- Turn on full-disk encryption (FileVault, BitLocker, LUKS). The service does not
  encrypt documents itself.
- Anyone who can sign in to your computer account can reach the database and make
  themselves a key. Keep that account to yourself.

## 2. The database

`compose.yml` runs Postgres 19, reachable only from this computer. Change its password
before the first start. You can instead use a Postgres you already run.

**Moving from Postgres 18.** The image keeps each major version's data in its own
folder (`/var/lib/postgresql/18/docker`, `/var/lib/postgresql/19/docker`), so Postgres
19 starts with an empty database beside your old one: nothing is lost, and nothing is
there. Before changing the image, dump with the old server, then restore into the new
one:

```sh
podman compose exec -T postgres pg_dump -U ips --format=custom \
  international_patient_summary_service_development > ips-18.dump
podman compose down          # then set the image to postgres:19
podman compose up -d
podman compose exec -T postgres pg_restore -U ips --no-owner \
  -d international_patient_summary_service_development < ips-18.dump
```

Check your summaries in the viewer, keep `ips-18.dump` with your backups, and only
then remove the old `18/` folder from the volume.

To limit what the running service can do, run migrations and `task` as the owner role,
and `start` as a second login:

```sql
CREATE ROLE ips_app LOGIN PASSWORD '…';
GRANT SELECT, INSERT, DELETE ON ips_documents TO ips_app;
GRANT INSERT ON ips_access_log TO ips_app;      -- it can add to the log, never change it
GRANT SELECT ON ips_access_key TO ips_app;      -- it can check the key, never make one
GRANT SELECT ON _sqlx_migrations TO ips_app;    -- readiness checks for pending migrations
```

A new migration may need new grants: read it before applying it. A database that is not
on loopback needs TLS in production, and is outside what this guide covers.

## 3. First start and upgrades

With `APP_ENV=production`, set `DB_URL` (or `DB_URL_FILE`) and
`CORS_ALLOWED_ORIGINS`, then:

```sh
cargo build --release
ips=target/release/international-patient-summary-service-with-axum
$ips check          # effective settings, secrets redacted; stops on a bad one
$ips db migrate     # as the owner role
$ips task key-new   # as the owner role; shown once
$ips start          # as ips_app
$ips health --ready
```

Leave `BINDING` unset. Anything but a loopback address is refused.

To upgrade: back up, read the new migrations, `db migrate`, then start the new build.
`db down`, `db reset` and `db truncate` refuse to run in production, so the way back
from a bad migration is your backup. A migration that tightens the document
constraint fails while a stored row breaks it, and is not applied.

## 4. The viewer

Build the viewer with your service's address and serve it on this computer:

```sh
cd ../international-patient-summary-ui-with-svelte
VITE_IPS_SERVICE_URL=http://localhost:1241 pnpm run build
pnpm run preview    # http://localhost:4173
```

Set `CORS_ALLOWED_ORIGINS=http://localhost:4173` for the service.

## 5. The access key

Keep it in a password manager. If it may have been seen, run `task key-new`: the old one
stops working at once. `task key-revoke` lets nobody in until you make another.

## 6. Backup and restore

```sh
pg_dump --format=custom --file=ips.dump "$OWNER_URL"
createdb ips_restored                                   # roles are not in the dump: create them first
pg_restore --exit-on-error --dbname=ips_restored ips.dump
```

Then check the restored copy: `db status` shows every migration applied, the row counts
of `ips_documents` and `ips_access_log` match, and the service reads a document you know.

- A dump holds whole health records. Encrypt it and keep it somewhere only you reach.
- Deleting a document in the service does not remove it from backups.
- Restoring an old backup brings back documents deleted since, and the key of that time.
  Run `task key-new` after a restore, and delete again what you had deleted.
- Try a restore now and then.

## Checklist

- [ ] Disk encryption is on, and the computer account is yours alone.
- [ ] The database password is not the one in `compose.yml`.
- [ ] The access key is in a password manager.
- [ ] Backups are encrypted, and a restore has been tried.
