# International Patient Summary service

The backend for the [International Patient Summary viewer](../international-patient-summary-ui-with-svelte/),
the frontend. It stores HL7 FHIR **International Patient Summary** (IPS)
document Bundles in Postgres and serves them back as FHIR JSON, so the viewer
can open a stored summary.

**It is a personal store for one person, on their own computer**: your own
summaries, and family members' ones if you keep them. It listens only on this
computer, one **access key** lets you in, and every create, read and delete is
written to an access log. There are no other users, accounts or roles.

Built with **Rust**, **Axum** 0.8, [**Axa**](https://crates.io/crates/axa)
0.31, **sqlx** 0.9, and **Postgres**.

- Specification: [spec/index.md](spec/index.md)
- Plan: [plans.md](plans.md) · Checklist: [tasks.md](tasks.md)

## Quick start

Requires Rust 1.99 or newer, and Postgres 19 (Docker or Podman runs it for you).

```sh
podman compose up -d          # or: docker compose up -d
cp .env.example .env && set -a && . ./.env && set +a
cargo run -- db migrate
cargo run -- task key-new     # prints your access key once: keep it safe
cargo run -- start            # http://localhost:1241, this computer only
```

Without a checkout, `cargo install --locked international-patient-summary-service-with-axum` installs the same
command line from [crates.io](https://crates.io/crates/international-patient-summary-service-with-axum); it takes the
settings in `.env.example` from the environment.

Use `localhost` as written: on some computers it listens on `::1` alone, where `127.0.0.1` does not answer.

Paste the key into the viewer's Service page. To keep real records, follow
[deployment.md](deployment.md) first.

| Command                               | What it does                                             |
| ------------------------------------- | -------------------------------------------------------- |
| `cargo run -- start`                  | Serve                                                    |
| `cargo run -- task key-new`           | Make your access key, replacing any earlier one          |
| `cargo run -- task key-revoke`        | Remove the key: nothing is let in until another is made  |
| `cargo run -- check`                  | Print effective settings, secrets redacted               |
| `cargo run -- health [--ready]`       | Probe the running server; non-zero unless it answers     |
| `cargo run -- db migrate` / `status`  | Apply migrations / show which have run                   |
| `cargo nextest run`                   | Unit and request tests that need no database             |
| `cargo nextest run --run-ignored all` | Everything, with `AXA_TEST_DB_URL` set                   |
| `make test-benchmarks` (from the root) | Criterion benchmarks of parsing and the IPS check        |
| `make test-coverage` (from the root)   | Line coverage with cargo-llvm-cov; needs `AXA_TEST_DB_URL` |

## Key exchange

What each connection negotiates (spec §6.3). Nothing here says anything is
safe against a quantum computer.

- **Viewer to service.** Plain HTTP over loopback: it never leaves this
  computer.
- **Service to Postgres.** With TLS, the service offers the hybrid first
  (S-PQC-3); it is used only if the server allows it (see `ssl_groups` below). The
  `compose.yml` database is on loopback.
- **Other Postgres clients** (`psql`, `pg_dump`, replication). Postgres 19, like 18, sets
  `ssl_groups` to `X25519:prime256v1`, so the server offers no hybrid until, with
  OpenSSL 3.5 or later, you set
  `ssl_groups = 'X25519MLKEM768:X25519:prime256v1'`. Test each client.

## The access key

Every `/fhir` request needs `Authorization: Bearer <key>`; `/_health/*` needs
none (spec §6.1). There is one key, `ips_<id>_<secret>`. The database keeps
only a hash of its secret, so it cannot be shown again: if you lose it, make
another, and the old one stops working at once. Treat it like a password to your
health records.

Every create, read, and delete is written to `ips_access_log` with the key's
id, never the key or the document.

## API

| Method   | Path                  | Answer                                                       |
| -------- | --------------------- | ------------------------------------------------------------ |
| `POST`   | `/fhir/Bundle`        | `201` with `Location` and the stored Bundle; `422` if not an IPS |
| `GET`    | `/fhir/Bundle`        | `200` with a `searchset` Bundle of subsetted documents, newest first (`_count`, `_cursor`) |
| `GET`    | `/fhir/Bundle/{id}`   | `200` with the Bundle (`application/fhir+json`), or `404`    |
| `DELETE` | `/fhir/Bundle/{id}`   | `204`, or `404`                                              |
| `GET`    | `/_health/live`, `/_health/ready`, `/_health/startup` | Probes                       |

```sh
read -rs KEY                  # paste the key; it is not shown or kept in history
printf 'header = "authorization: Bearer %s"' "$KEY" |
  curl -i --config - -X POST http://localhost:1241/fhir/Bundle \
    -H 'content-type: application/fhir+json' \
    --data-binary @tests/fixtures/IPS-examples-Bundle-01.json
```

Errors are RFC 9457 problems (`application/problem+json`) with a stable
`code`, for example:

```json
{ "status": 422, "code": "not_a_patient_summary",
  "detail": "The Composition's type is not LOINC 60591-5 (Patient summary Document).",
  "errors": [{ "pointer": "#/entry/0/resource/type" }] }
```

## With the viewer

Set `CORS_ALLOWED_ORIGINS` to the viewer's origin
(`http://localhost:5173` for its dev server, as in `.env.example`). `*` is
refused.

## Layout

- `src/main.rs`: the command line: `start`, `db` and `task`.
- `src/lib.rs`: defaults, routes, context, and the app behind the key check.
- `src/crypto.rs`: the TLS provider, installed first (spec §6.3).
- `src/auth.rs`: the access key, and the refusal to listen beyond this computer.
- `src/routes.rs`: handlers. `src/ips.rs`: the IPS check. `src/store.rs`: SQL.
- `migrations/`: sqlx reversible migrations.
- `compose.yml`: Postgres, reachable only from this computer.
- `benches/ips.rs`: Criterion benchmarks of JSON parsing, the IPS check, and NUL scanning.
- `tests/main.rs`: folded integration test binary with `tests/main/` modules
  (`api.rs`, `auth.rs`, `binary.rs`, `crypto.rs`, `units.rs`);
  `tests/fixtures/`: the IPS IG examples.

## License

See [LICENSE.md](LICENSE.md).
