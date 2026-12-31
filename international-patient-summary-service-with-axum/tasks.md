# International Patient Summary service with Axum — Tasks

Checklist for [plans.md](plans.md). Spec: [spec/index.md](spec/index.md).

## Reader checks, 29 December 2026

- [x] §8. Preserve socket paths and prevent database overrides in binary tests.

- [x] S-API-7. Check version precedence, ties, and numeric or padded
      target fields in the shared reference cases.

- [x] S-API-1. Verify 14 shared Unicode and nesting cases over HTTP and
  document the NUL refusal before S-API-2.
- [x] S-API-5–8. Match the viewer's UUID grammar and check projected fields
  at and one byte over each limit against PostgreSQL.

## Second audit review, 28 December 2026

- [x] S-API-7. Exercise invisible prefixes and schemeless subject paths in the shared cases.
- [x] §4. Test the read and write timeout responses through the middleware.
- [x] Update Axa to 0.31.1 and the eligible async-trait, cc and proc-macro2 versions.

## Audit follow-up, 26 December

- [x] S-SAFE-1. Verify production check output and explicit loopback overrides.
- [x] S-API-2/7. Exercise the shared whitespace cases, consolidate Type/id
      matching and check signed exponent boundaries.

## P1 — Scaffold and the document API

- [x] **P1-T1** Crate with Axa 0.16, now 0.19 (`postgres-sqlx`), sqlx 0.9, strict lints
      (`missing_docs`, pedantic clippy, no `unsafe`).
      Verify: `cargo clippy --all-targets -- -D warnings`.
- [x] **P1-T2** Migration `ips_documents` with the document check constraint (spec §3).
      Verify: `cargo run -- db migrate && cargo run -- db status`.
- [x] **P1-T3** IPS gate `src/ips.rs` (S-API-2) with unit tests, including
      the five IG examples. Verify: `cargo test ips::`.
- [x] **P1-T4** Routes `POST`, `GET`, `DELETE /fhir/Bundle` (S-API-1..6).
      Verify: `cargo nextest run --run-ignored all` with `AXA_TEST_DB_URL`.
- [x] **P1-T5** Health with a migrations check; production refusal (S-SAFE-1).
- [x] **P1-T6** Manual check against a running service: CORS for
      `http://localhost:5173`, `403` for a cross-site write, `no-store` on
      Bundles, refusal under `APP_ENV=production`. (Done 2026-11-15.)
- [x] **P1-T7** `compose.yml`, `.env.example`, CI workflow, README, AGENTS.
- [x] **P1-T8** CI run green on GitHub: the repository's
      `.github/workflows/service-check.yml` (Postgres 18, fmt, clippy, every
      test, MSRV build) on a push to `main` that changes this folder. (Green
      2026-11-17, run 44069937130.)

## P2 — Viewer integration

- [x] **P2-T1** The viewer accepts HTTP only for literal loopback hosts while
      its development server is running; production remains HTTPS-only
      (viewer F-LOAD-3 and `load.test.ts`).
- [x] **P2-T2** End-to-end check: stored `bundle-minimal` in a development
      service, opened its loopback URL in the viewer's development build, and
      saw Martha DeLarosa render (headless Chromium, 2026-11-19).

## P3 — Authentication and authorisation

- [x] **P3-T1** The user chose both (2026-11-17), with Axa 0.19.0 (a cooldown
      exception the user approved, with `axa-test` 0.10.0 and the Keycloak and
      PASETO crates Axa 0.19 requires).
- [x] **P3-T2** Guard every `/fhir` route (S-AUTH-1/2), one role policy
      (S-AUTH-3, `src/policy.json`), and the access log of every create, read,
      and delete (S-AUDIT-1). Verify: `tests/auth.rs`; by hand against Keycloak
      26.8.2 with `keycloak/ips-realm.json`, in production mode (2026-11-17).
- [x] **P3-T3** S-SAFE-1 now refuses production without an authenticator.
- [x] **P3-T4** Access by record: not needed. There is one owner (P3-T7).
- [x] **P3-T5** A way to mint PASETO tokens for development (the service
      checks them and issues none): `development_paseto` uses Axa's public,
      throwaway test key and is documented as unsafe for deployment.
      Verify: its unit tests mint a token accepted by the matching verifier.
- [ ] **P3-T6** Retention of `ips_access_log` (with P5-T2).

- [x] **P3-T7** Single owner (2026-12-05, the user's decision): one access key
      (`axa::api_tokens`, `task key-new` / `key-revoke`), loopback only; Keycloak,
      PASETO, roles, the policy, the development issuer and the container image
      removed. Supersedes P3-T1..T5 and P5-T1. Verify: `tests/auth.rs`,
      `tests/main/binary.rs`, `pnpm run test:e2e:service` in the viewer.

## P4 — Listing

- [x] **P4-T1** `GET /fhir/Bundle` with cursor pagination, filtered by policy
      (S-API-7/8/9). Per-record filtering waits for P3-T4. Verify: `tests/api.rs`.
- [ ] **P4-T2** Decide `Bundle.identifier` uniqueness.

## P5 — Operations

- [x] **P5-T1** Container image (`Containerfile`, `compose.yml` profile `image`)
      and the development notes (README). Production notes follow P3.
- [ ] **P5-T2** Retention, erasure, backup and restore. [deployment.md](deployment.md) has
      the backup and restore steps (2026-12-04); retention, erasure and recovery
      objectives are the owner's decision.
- [x] **P5-T3** Deployment guide ([deployment.md](deployment.md)). Checked 2026-12-04 on
      a local Postgres: the restricted role serves store, list, read, delete and
      readiness; a dump restores with equal row counts and documents.

## P7 — Post-quantum key exchange (spec §6.3)

- [x] **P7-T1** `aws-lc-rs` installed first (S-PQC-1); the Postgres gap pinned
      by a test (S-PQC-3, closed by P7-T2). Verify: `tests/main/crypto.rs`.
- [x] **P7-T2** Axa 0.25.0 (2026-12-06; the user lifted the cooldown, also for
      the crates it requires, `axa-postgres-sqlx` 0.2.2 and `axa-api-tokens` 0.1.1,
      and for `axa-test` 0.16.0): sqlx and Axa on `aws-lc-rs`, `ring` no longer
      built, and the Postgres gap closed. `src/crypto.rs` stays as the check that
      the hybrid is preferred. Verify: `tests/main/crypto.rs`.
- [ ] **P7-T3** Record the negotiated group of each outbound connection as a metric
      (needs support in Axa or the libraries).

## P6 — Test coverage

- [x] **P6-T1** Measure: `AXA_TEST_DB_URL=postgres://… cargo llvm-cov nextest --summary-only --run-ignored all`
      (cargo-llvm-cov; `--lcov` for per-line misses). First reading with Postgres:
      81% of lines; without it, 65% (the database tests are ignored).
- [x] **P6-T2** Unit tests for the refusals' words and pointers, the PASETO
      configuration errors, and the authenticator's debug print (`tests/main/units.rs`):
      86% of lines.
- [x] **P6-T3** The built binary run from a test (`tests/main/binary.rs`: `check`,
      no tasks, no worker, production without authentication, `health` with no
      server, and with Postgres `db migrate|status|truncate` and `start` with
      `health` live and ready): 95% of lines.
- [x] **P6-T4** `db down` and `db reset` through the binary, and the authenticators'
      debug print: 96% of lines (25 of 631 missed). What is left runs only in the
      `start` child, which the test kills, so its coverage is never written
      (`main.rs`), plus the Keycloak health check (`lib.rs`), the warning when
      authentication is off, and one fixture line in `ips.rs`.
- [x] **P6-T5** Checked arithmetic (RCA-ENF-1, -2, -4): the lint set in `Cargo.toml`, `clippy.toml`,
      and release `overflow-checks`. `unwrap_or` with a cited fallback stays allowed
      (the status `smallint` in `store.rs`); the bundle `id` is set without indexing; the three
      embedded-constant `expect`s are recorded with `#[expect(..., reason)]`.
- [x] **P6-T6** The updated checked-arithmetic rules (input validation RCA-IN, no `clamp`, no `panic!`,
      `unreachable!`, `todo!`, no default numeric fallback): lints and `clippy.toml` extended; the
      `ips_access_log.status` fallback became an error (`store::status_column`); a non-text environment
      variable stops startup instead of reading as unset (`auth::from_vars`); the `unreachable!` in
      `main.rs` became an error; figures declared in spec §7.1. Left as the spec says: a malformed id is a
      `404` (S-API-5).
- [x] **P6-T7** Tests run with cargo-nextest (`.config/nextest.toml`, profile `ci` in `service-check.yml`): one process per test, run in parallel, every failure reported. Same tests and coverage: nextest runs the unit, request, and binary tests and the ignored database tests (`--run-ignored all`); it does not run doc tests, and the crate has none. `cargo test` still works.
- [x] **Audit 2026-12-07**: `bundle` stored as PostgreSQL `json` (`$2::json` / `bundle::text` via `serde_json` `arbitrary_precision`) with a `listing` `jsonb` projection to keep exponent number tokens (`1.20e+3`, `1e-21`, `1e+21`); listing resolves the subject across all entries at the winning tier before checking `Patient` (S-API-7).
- [x] **Postgres 19** (2026-12-10): `compose.yml`, `service-check` and `viewer-service-check` use `postgres:19`; `deployment.md` moves a Postgres 18 volume by dump and restore; the 49 tests pass on 19.0. Its `ssl_groups` default is still `X25519:prime256v1`.
- [x] **Tooling** (2026-12-10): criterion benchmarks (`benches/ips.rs`, `make test-benchmarks`: parse about 270 µs, check about 0.2 µs, NUL scan about 26 µs for the all-sections fixture); `make test-coverage` (cargo-llvm-cov over nextest, 98.58% of lines, 94.95% of regions); `make ci-minimum-supported-rust-version` (Rust 1.98 and 1.99), and Rust 1.100.1 checks too.
- [x] **Dependencies to replace** (2026-12-24): `chrono` reached only the tests, through `axa-test` → `axum-test` → `expect-json`; `tests/main/support.rs` replaces `axa-test`, so it is gone, and nothing needs `jiff`. `ring` is in `Cargo.lock` but in no build (`cargo tree -i ring --target all` prints nothing). No `cron`, `mimalloc` or `tarpaulin`.

## 25 December 2026 audit

- [x] S-API-7. Exercise exact, missing and padded references with the shared reader fixtures.

## 31 December 2026 audit

See [the audit](../docs/audits/2026-12-31.md).

- [x] 13. S-SAFE-1. `health` asks where `start` listens, in production too.
- [x] 16. S-HEALTH-1, S-API-7, S-AUDIT-1, routes. Test a pending migration, the list's statement limit, the log of a `404` delete and the exact route set.
- [x] 28. S-WEB-1, §7.1, S-AUTH-2. Refuse a `*` origin, a setting that cannot be read, and task arguments.
- [x] 29. S-API-7. Byte limits for the subject reference and the patient's `fullUrl` and id, with the viewer's `listingOf`.
- [x] 35. State the database-error statuses and the 10 MiB body limit as the service has them.
