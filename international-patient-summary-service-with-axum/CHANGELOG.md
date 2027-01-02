# Changelog

## 0.2.12 — 2027-01-02

- Update `serde_json` to 1.0.158 and `uuid` to 1.30.1. No change to the service's code.

## 0.2.11 — 2027-01-02

- Update Axa to 0.33.0 (`axa-environment` 0.2.3, `axa-postgres-sqlx` 0.2.6) and Tokio to 1.55.1. No change to the service's code.

## 0.2.10 — 2027-01-01

- `health` asks the address `start` listens on, so `health --ready` in production with no `BINDING` no longer calls a healthy service down where `localhost` is `::1`.
- A CORS origin of `*`, and a setting that is set and cannot be read, now stop the service in every environment. `task key-new` and `task key-revoke` refuse arguments.
- The document list omits a subject reference or patient `fullUrl` over 4,096 bytes and a patient id over 64, so a list page stays small. The viewer's list reads the same limits.
- Tests now fail if the pending-migrations readiness check, the list's 30-second limit, the log of a `404` delete, or the exact set of routes is lost.

## 0.2.9 — 2026-12-29

- Align reads, deletes, cursors, JSON input boundaries, list byte limits and versioned reference resolution with the viewer and mobile readers.
- Keep binary tests on their isolated PostgreSQL database.
- Update Axa to 0.31.1 and eligible dependencies within the two-day publish age.

## 0.2.8 — 2026-12-27

- Report effective production settings with secrets redacted. Handle extreme decimal exponents in list projections and share the SQL reference pattern.
- Check subject whitespace against the same fixtures as all three readers.
- Update the compression and WebAssembly dependencies in the lockfile.

## 0.2.7 — 2026-12-26

- Lockfile update within the two-day publish age (`thiserror` 2.0.24, `uuid` 1.30.0). No behaviour change.

## 0.2.6 — 2026-12-26

- Axa 0.31.0 (`axa-environment` 0.2.2, `axa-postgres-sqlx` 0.2.5) and `rust-version` 1.99 (Rust 1.101.0); a write that exceeds the request timeout now answers `504` rather than `408` (Axa MID-9).

## 0.2.5 — 2026-12-25

- The document list ignores whitespace around subject references and requires an exact URL match
  for any URI scheme or leading double slash. An unmatched URL can no longer name a different patient.

## 0.2.4 — 2026-12-24

- No change to the service: it keeps the version number of the other projects. A new test shows that a create or delete
  which cannot be logged is undone (S-AUDIT-1).

## 0.2.3 — 2026-12-24

- The request tests have their own client and databases (`tests/main/support.rs`) in place of `axa-test`, so `chrono`
  (RUSTSEC-2026-0543) and 44 other crates are no longer in `Cargo.lock`. No change to the service.

## 0.2.2 — 2026-12-24

- No change to the service: it keeps the version number of the other projects. Its plan says what is done.

## 0.2.1 — 2026-12-23

- Published on crates.io.
- Axa 0.27.1 (`axa-test` 0.18.1), tokio 1.55.0 and smaller lockfile updates. No behaviour change.
- The list matches a document's patient by exactly the viewer's rule, so it no longer names one for a document the
  viewer refuses.
- A number too large for PostgreSQL's `jsonb` no longer stops a document being stored, and a document that its new `id`
  takes past 10 MiB is refused rather than stored where no reader could open it.
- The list query takes time in proportion to a document's entries, not to their square, and stops after 30 seconds.

## 0.2.0 — 2026-12-20

- `Cargo.lock` refresh within the two-day publish age (`aws-lc-rs` 1.20.0, `aws-lc-sys` 0.48.0, `axum-test` 21.1.0, `serde` 1.0.230, `tracing-subscriber` 0.3.24, `rand` 0.10.5). No behaviour change.
- Axa 0.27.0 (`axa-test` 0.18.0), tracing 0.1.45, rustls 0.23.49 and tokio 1.54.2. No behaviour change.
- Postgres 19 (`compose.yml`, CI); `deployment.md` says how to move a Postgres 18
  volume across with `pg_dump` and `pg_restore`.
- `bundle` is stored as PostgreSQL `json` alongside a `listing` `jsonb`
  projection, preserving exponent number tokens such as `1.20e3` and `1e-21`
  across `POST` and `GET`; `GET /fhir/Bundle` resolves the subject across all
  entries at the best matching step before checking `Patient` (S-API-7).
- Axa 0.25.0 (`axa-test` 0.16.0): every TLS connection, Postgres included, uses
  `aws-lc-rs` and offers `X25519MLKEM768` first; `ring` is no longer built.
- **Now a personal store for one person on their own computer** (2026-12-05).
  It listens only on loopback, and one access key lets the owner in (`task
  key-new`, `task key-revoke`; only a hash is stored). Keycloak, PASETO, roles,
  the development issuer, the container image and `keycloak/` are removed; the
  entries below that mention them describe earlier work.
- The list names a subject only when the reference means one Patient, and honours
  `_history` against `meta.versionId` (S-API-7). A new migration closes the NULL
  gap in the entry-array constraint.
- TLS the service starts uses `aws-lc-rs`, which prefers the hybrid
  `X25519MLKEM768` (spec §6.3). The Postgres connection is not covered yet.
## 0.1.0

First implementation of the specification (spec/index.md).

- Axum 0.8 service on Axa 0.23 with sqlx 0.9 and Postgres (`axa-test` 0.14).
- Authentication (spec §6.1): Keycloak access tokens, PASETO `v4.public`
  tokens, or both, on every `/fhir` route; one access policy by role
  (`ips-reader`, `ips-writer`, `ips-admin`), reads included; an
  `ips_access_log` row for every create, read, and delete, written with the
  change or before the document is sent. A development Keycloak realm in
  `keycloak/ips-realm.json` (`compose.yml --profile keycloak`).
- `health [--ready]` probes the local server, for an image with no `curl` (Axa 0.16).
- `POST /fhir/Bundle` stores an IPS document Bundle after a structural check;
  `GET` and `DELETE /fhir/Bundle/{id}` read and remove it.
- The development realm's `ips-viewer` client allows `http://localhost:5173/*` as a
  post-logout redirect, so the viewer can sign out at Keycloak too (its F-SIGN-9).
- `GET /fhir/Bundle` lists documents newest first with `_count` and `_cursor` paging
  (S-API-7/8/9): each is subsetted to the Composition's title, date and subject and
  the subject's name, as the viewer's `SummaryListing` needs, and logged as a read.
- Health probes with a pending-migrations check (and Keycloak's keys); refuses
  to start in production without an authenticator.
- Unit and request tests, including the five IPS IG example Bundles.
- `Containerfile`: a distroless image with `health --ready` as its check;
  `compose.yml --profile image` runs it with Postgres.
- `rust-version` 1.98 (stable minus two), with an MSRV CI job.
- The viewer's public tour mirrors this API in memory (spec S-WEB-3).
