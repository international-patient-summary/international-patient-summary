# International Patient Summary service — Specification

The backend for [`international-patient-summary-ui-with-svelte`](../../international-patient-summary-ui-with-svelte/),
the frontend viewer. It stores HL7 FHIR International Patient Summary (IPS)
document Bundles in Postgres and serves them back as FHIR JSON, so the viewer
can open a stored summary.

**It is a personal store for one person, on their own computer** (root
[AGENTS.md](../../AGENTS.md)): the owner keeps their own summaries, and may
keep family members' ones. It listens only on loopback, and one access key lets
the owner in. There are no other users, accounts or roles.

This file is the source of truth. A change in behaviour carries a spec edit, a
code edit, and a test edit together. Requirement IDs (`S-API-1`) name the test
that proves them in [§8](#8-verification).

Revision: 2026-12-06 (Axa 0.25.0: `aws-lc-rs` for every TLS connection, `ring` no longer built). 2026-12-05 (single owner: one access key and loopback only; Keycloak, PASETO, roles and the container image removed). 2026-11-30 (hardened IPS check, SQL listing, cursor bounds, DB constraint, and Axa 0.23.1). Development PASETO issuer 2026-11-20. Local viewer transport 2026-11-19. Authentication, access log and container image 2026-11-17. Initial 2026-11-15.

## 1. Scope

In scope:

- Accept an IPS document Bundle (FHIR JSON), check that it is one, and store it.
- List stored Bundles newest first, subsetted to listing fields and paged by cursor (§4.4).
- Serve a stored Bundle by id, exactly as it was sent apart from `Bundle.id`.
- Delete a stored Bundle.
- One access key for the owner, and an access log of every create, read, and
  delete (§6.1).
- Health probes, configuration, logging, and graceful shutdown, from Axa.

Not in scope yet (see [plans.md](../plans.md)):

- Other users, accounts, roles or per-record access: there is one owner.
- Being reached from another machine, including a phone on the same network.
  The mobile apps keep their own copies and make no network request.
- Full FHIR profile validation, FHIR search, `_history`, or a FHIR
  `CapabilityStatement`. This is not a FHIR server; it borrows FHIR's paths
  and media type so the viewer and other tools recognise what they get.
- YAML. The viewer converts YAML to JSON in the browser; this service speaks
  FHIR JSON only.

> **Safety.** The service is a store, not a medical device. It never changes
> a document's clinical content: what comes back is what was sent.

## 2. Stack

| Concern        | Choice                                                         |
| -------------- | -------------------------------------------------------------- |
| Language       | Rust, edition 2024, `rust-version` 1.99 (stable minus two)     |
| HTTP           | Axum 0.8, through Axa 0.31.1 (`postgres-sqlx`, `api-tokens`)  |
| TLS            | `rustls` 0.23 with `aws-lc-rs` as the process's provider (§6.3); the service listens in plain HTTP |
| Auth           | One access key, an `axa::api_tokens` token, checked by `src/auth.rs`       |
| Database       | Postgres (16 or newer; developed on 19) through sqlx 0.9       |
| Migrations     | sqlx reversible migrations in `migrations/`, compiled in       |
| Errors         | RFC 9457 problem details (`application/problem+json`), by Axa  |
| Tests          | `cargo nextest run` (cargo-nextest; `.config/nextest.toml`); `tests/main/support.rs` sends requests to the full router, and gives each test a database of its own |

Axa is a library, not a framework: `src/main.rs` reads as ordinary Axum from
the top down.

## 3. Data

Three tables. `ips_documents`:

| Column       | Type          | Notes                                                               |
| ------------ | ------------- | ------------------------------------------------------------------- |
| `id`         | `uuid`        | Primary key, a random (v4) UUID the service issues                  |
| `bundle`     | `json`        | The Bundle as written, with `id` set to the row's `id`              |
| `listing`    | `jsonb`       | Parsed subset of entries for `GET /fhir/Bundle` listing projection  |
| `created_at` | `timestamptz` | When it was stored                                                  |

A check constraint holds that `bundle` is an object with `resourceType =
'Bundle'`, `type = 'document'`, `id` equal to the row's, and an array
`entry`, and that `listing` is an object with an array `entry`, each false
rather than unknown when missing, so no path can store anything else. A
migration that tightens it fails while a row breaks it.

`ips_access_log`, one row per request that reached a document's id
(**S-AUDIT-1**):

| Column      | Type          | Notes                                                       |
| ----------- | ------------- | ----------------------------------------------------------- |
| `id`        | `bigint`      | Identity                                                    |
| `at`        | `timestamptz` | When                                                        |
| `subject`   | `text`        | The id of the access key used, which is not a secret        |
| `issuer`    | `text`        | Empty; filled only in rows from before the access key       |
| `action`    | `text`        | `create`, `read`, or `delete`                               |
| `bundle_id` | `uuid`        | The document; no foreign key, so a deletion keeps its log   |
| `status`    | `smallint`    | The answer's status                                         |

It holds no document content, name, email, or key.

`ips_access_key`, at most one row (**S-AUTH-2**): the key's `id`, the SHA-256
`hash` of its secret, and `created_at`. The secret is never stored.

`bundle` is stored as PostgreSQL `json`, so laboratory result precision and
exact JSON number tokens — including trailing zeroes (`1.2300`, `4.00`) and
exponents (`1.20e+3`, `1e-21`, `1e+21`; `serde_json` normalizes an unsigned
exponent like `1.20e3` to `1.20e+3` on input while preserving the mantissa and
exponent) — survive round trips without expansion (`serde_json`'s
`arbitrary_precision`; test `a_number_keeps_the_digits_it_was_sent_with`).
Previously normalized tokens in older `jsonb` rows cannot be recovered from the
stored value alone. The round trip promise (**S-API-3**) is JSON equality with
exact number spellings.

## 4. API

All paths are relative to the service root. Bodies are FHIR JSON
(`application/fhir+json`; `application/json` is also accepted on input).
Every answer carrying a Bundle has `Cache-Control: no-store`, because it is a
patient's record. Every `/fhir` request needs the access key (§6.1): without
it, or with a wrong one, `401`, before anything below.

A request that exceeds the middleware timeout returns `408` for a read
and `504` for a write. A timed-out POST or DELETE may have committed.
Check the list before retrying. The timeout test in `tests/main/api.rs`
covers all three methods.

### 4.1 `POST /fhir/Bundle` — store a document

- **S-API-1** Accepts a JSON body of at most 10 MiB (10 485 760 bytes),
  matching the viewer and mobile apps' input limit. Larger is `413`, as is a
  document that S-API-3's `id` would make larger. A body that is not JSON is `415` (wrong media type)
  or `400`/`422` (malformed), as Axa answers them.
  The JSON parser rejects unpaired surrogate escapes in keys or values
  and more than 127 simultaneously open objects and arrays (`400`).
  The root and empty containers count. Scalars add no level. Before S-API-2,
  reject NUL in any decoded key or string value (`400`, `invalid_json`)
  because the PostgreSQL projection cannot store it.
- The listing projection uses null for numbers outside its bounds (over
  1,000 characters or an exponent outside −1,000 through 1,000). Apply
  these bounds without changing the stored document.
- **S-API-2** The body must be an IPS document. The checks run in this order,
  and the first that fails answers `422` with a problem whose `code` names
  it and whose `errors[0].pointer` says where:

  | `code`                  | Requirement                                                   | `pointer`                               |
  | ----------------------- | ------------------------------------------------------------- | --------------------------------------- |
  | `not_a_bundle`          | An object with `resourceType` `Bundle`                        | `#/resourceType`                        |
  | `not_a_document`        | `type` is `document`                                          | `#/type`                                |
  | `no_composition`        | `entry[0].resource.resourceType` is `Composition`             | `#/entry/0/resource/resourceType`       |
  | `not_a_patient_summary` | The Composition's `type.coding` has `http://loinc.org` `60591-5` | `#/entry/0/resource/type`           |
  | `no_subject`            | The Composition has a non-blank `subject.reference`           | `#/entry/0/resource/subject/reference`  |

  These mirror what the viewer needs to display a document (its spec §6.2).
  A problem never quotes the document.
- **S-API-3** On success: `201 Created`, `Location: /fhir/Bundle/{id}`, and
  the stored Bundle as the body. The service sets `Bundle.id` to `{id}`,
  replacing any `id` the client sent, and changes nothing else.

### 4.2 `GET /fhir/Bundle/{id}` — read a document

- **S-API-4** `200` with the stored Bundle, `Content-Type:
  application/fhir+json`. The viewer's URL loader (its F-LOAD-3) can open
  this URL directly.
- **S-API-5** `404` for an id that is not stored, and for any text that is
  outside the service's v4 UUID format. Accept hexadecimal digits in either
  case with hyphens in the 8-4-4-4-12 pattern, version nibble `4` and
  variant nibble `8`, `9`, `a` or `b`. Apply this format to cursor ids too
  (S-API-8). Malformed and unknown document ids give the same response.

### 4.3 `DELETE /fhir/Bundle/{id}` — delete a document

- **S-API-6** `204` once deleted; `404` as in **S-API-5**, including for a
  second delete of the same id.

### 4.4 `GET /fhir/Bundle` — list documents

- **S-API-7** `200` with a `searchset` Bundle, newest document first. Each
  entry has `fullUrl` `/fhir/Bundle/{id}` and, as its `resource`, the
  document subsetted to what a list shows (the viewer's `SummaryListing`,
  its spec §6.8) and tagged `SUBSETTED` in `meta.tag`: the Composition with
  only `title`, `date` and `subject.reference`, then the subject's entry
  with only `resourceType`, `id`, `name` and `meta.versionId`. Omit a field
  from the list when it exceeds its byte limit. The title may use 4,096
  UTF-8 bytes, date and version id 64 each, and the complete name array
  8,192 as PostgreSQL `jsonb` text, including punctuation and spaces.
  Keep the full fields in the stored document and on read. The subject is matched
  as the viewer matches it: first an exact `fullUrl`, then `Type/id` under
  the Composition's base, then `Type/id` or a `fullUrl` ending in it. A
  `Type/id` is a type name and a FHIR id (letters, digits, `-` and `.`, at most
  64), and a `fullUrl` that does not end in one has no base. A
  `/_history/{version}` must equal `meta.versionId`. Compare target URLs,
  ids and version ids as written JSON strings. Filter by version before
  ranking the literal URL first and the URL without its history suffix
  second, ahead of relative matches. Resolution considers every
  entry at the best matching step, and includes the subject only when that sole
  match is a `Patient`. Ignore surrounding Unicode White_Space when matching a reference.
  S-API-2 uses the same set to identify blank subject references. This
  includes U+0085 and excludes U+FEFF.
  Only `Type/id` or `/Type/id` with an optional history suffix can match by
  base or ID. Other paths require an exact URL match. No section, entry, birth date or identifier is listed.
  The fields that find the patient have byte limits too: the Composition's
  `subject.reference` and the subject's `fullUrl` may use 4,096 UTF-8 bytes
  each, as written, and its `id` 64; a `fullUrl` or `id` that is not a string
  is omitted. With no reference listed, no subject entry follows. A patient the
  remaining fields no longer identify is not named by a reader.
  It has no `total`. Its query takes time in proportion to the entries it
  reads, and stops after 30 seconds, before the request does.
- **S-API-8** `_count` (1 to 100, default 20) sets the page size; `_cursor`
  continues from the `next` link, which is present exactly when another
  page follows. A cursor is a storage time and an id, so it stays valid when
  the document it ended on is deleted. A `_count` or `_cursor` that is not
  understood is `400` with `code` `invalid_count` or `invalid_cursor` and
  `errors[0].parameter` naming it.
- **S-API-9** Every document listed is logged as a `read` with status 200,
  before the page is sent (**S-AUDIT-1**); an empty page logs nothing. The
  owner's list holds every stored document.

### 4.5 Health

- **S-HEALTH-1** `/_health/live`, `/_health/ready`, and `/_health/startup`,
  from Axa. Readiness and startup fail, naming `migrations`, while a
  migration is pending.

## 5. Browser access and the viewer

- **S-WEB-1** CORS sends nothing until `CORS_ALLOWED_ORIGINS` lists the
  viewer's origin (for example `http://localhost:5173` in development). `*`,
  alone or among other origins, is refused at boot in every environment, by
  every command that reads the settings (§7): it would also turn off S-WEB-2's
  refusal of cross-site writes.
- **S-WEB-2** Axa's standard stack refuses a cross-site write (`403`) and
  sets security headers on every answer. The service adds no exception.
- **S-WEB-3** The viewer's public tour runs without this service, through
  `TourService` (viewer spec §6.8), which mirrors §4: ids, the S-API-2 check
  order, codes and pointers, and `404`s. A change to §4 changes the viewer's
  `src/lib/service/` and its spec in the same commit.
- **S-WEB-4** The viewer calls this service over loopback `http`: its
  development server by default, and a build that names the service in
  `VITE_IPS_SERVICE_URL` (viewer F-SIGN-4). Its URL loader is unchanged.

## 6. Safety and privacy

- The `check` command reports the effective redacted startup settings,
  including the localhost default in production, before connecting to a database.
- **S-SAFE-1** The service listens only on loopback. With `BINDING` (or
  `--binding`) naming anything but `localhost` or a loopback address, `start`
  and `check` exit non-zero naming it, in every environment. With none set it
  is `localhost`, in production too, and `health` asks there. Every `/fhir` route needs the key in every
  environment: there is no mode without it.
- **S-SAFE-2** Logs carry document ids, never document content, patient
  names, or identifiers. Database errors reach the log only. A client gets a
  problem that says nothing of the database: `409` or `422` for a broken
  constraint, `503` when the database cannot serve for now, and otherwise
  `500`, as Axa maps them.
- **S-SAFE-3** `db down`, `db reset`, and `db truncate` run only in
  development or test with `AXA_DESTROY_DATA=true`, as Axa's command line
  enforces.

### 6.1 The access key and the access log

- **S-AUTH-1** Every path but `/_health/*` needs `Authorization: Bearer
  <key>`. Missing, malformed or not the current key: `401`,
  `WWW-Authenticate: Bearer`, a problem with `code` `unauthorized` and
  `detail` `invalid token`, whatever the cause. The cause goes to the log in
  an `auth_refused` warning; the key never does. A key that cannot be checked
  because the database cannot be reached lets nothing in (`503`).
- **S-AUTH-2** There is at most one key, `ips_<id>_<secret>`: an Axa API
  token holding 244 random bits. `task key-new` makes it, prints it once on
  standard output, and replaces any earlier one at once. `task key-revoke`
  removes it. Only the id and the SHA-256 hash of the secret are stored, and
  the hash is compared in constant time. It does not expire. Neither task takes
  an argument: with one, the command fails and no key is made or removed, since
  a key cannot be limited.
- **S-AUTH-3** The key's holder is the owner and may list, store, read and
  delete. There are no roles.
- **S-AUDIT-1** Every create, read (a list included, S-API-9), and delete of a
  document id writes an `ips_access_log` row (§3), the `404`s included: a
  create and a delete in the same transaction as the change, a read before the
  document is sent. If the row cannot be written the answer is an error
  (S-SAFE-2; `500` for a fault in the database) and carries no document. An id that is not a v4 UUID is a `404` with no row,
  since no document can have it.

### 6.3 Transport cryptography

Rules and reasons: [`spec/post-quantum-cryptography`](../../spec/post-quantum-cryptography/index.md)
and its [inventory](../../spec/post-quantum-cryptography/inventory.md).

- **S-PQC-1** `main` installs `aws-lc-rs` as the process's TLS provider before
  anything of Axa's. The provider's first key exchange group must be
  `X25519MLKEM768`, or the command fails. No group list is pinned.
- **S-PQC-3** The Postgres connection offers `X25519MLKEM768` first and keeps
  the classical groups: sqlx, as Axa 0.31 builds it, uses `aws-lc-rs`. What is
  negotiated also depends on the server. `ring` is not built.
- The service makes no other outbound connection, and accepts none from
  another machine (S-SAFE-1). It does no signing; the access key is random
  and stored as a hash.

## 7. Configuration

There are no config files. Axa reads the environment; `check` prints the
effective settings with secrets redacted, and `health [--ready]` asks the
server on this machine for its probe, at the address `start` listens on with
the same settings (S-SAFE-1), and exits non-zero unless it answers.
`task` lists the tasks of S-AUTH-2. A setting that is set and cannot be read
(a number, a yes or no, a name) is never replaced by its default: `check`,
`start`, `db`, `task key-new`, `task key-revoke` and `health` fail naming
it, in every environment. A blank value counts as unset. A name Axa no longer
reads, such as `DATABASE_URL`, which other tools set, is a warning outside
production and refused in it, as Axa has it. The ones this service relies on:

| Variable               | Default (development)                                                    |
| ---------------------- | ------------------------------------------------------------------------ |
| `APP_ENV`              | `development`                                                            |
| `DB_URL` / `DB_URL_FILE` | Postgres on localhost, database `international_patient_summary_service_development` |
| `DB_AUTO_MIGRATE`      | `true` outside production                                                |
| `PORT`                 | `1241`                                                                   |
| `CORS_ALLOWED_ORIGINS` | none                                                                     |
| `BINDING`              | `localhost`; only loopback is accepted (S-SAFE-1)                        |

### 7.1 Numeric figures and input (RCA-DECL-1, RCA-IN)

The service computes almost nothing; its numbers are limits and identifiers. Each is
declared here, and an input outside its range is an error, never a bound or a default
(RCA-IN-2).

| Figure | Type and range | Unknown / absent | Out of range or malformed | Fallback |
| ------ | -------------- | ---------------- | ------------------------- | -------- |
| Body size | at most 10 MiB, 10 485 760 bytes (S-API-1) | an empty body is not JSON: `400`/`422` | `413`, never truncated | none |
| Bundle id | a hyphenated version 4 UUID (S-API-5) | no route without one | `404`, as for an id not stored | none |
| `ips_access_log.status` | `u16` HTTP status, stored as `smallint` (`i16`) | always supplied | the write is refused with an error naming the column, and so the request fails; no other value is logged (RCA-P-9) | none |
| `PORT` and other settings | as Axa declares them | the default in §7 applies only when the variable is not set | startup fails naming the setting | none |

## 8. Verification

Each database test creates a fresh database. Binary tests use the same
server and connection options as `AXA_TEST_DB_URL`, including a Unix socket
in the query. Replace the database path and remove all `dbname` overrides.
Check the resulting database name before invoking any database command.

```sh
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo nextest run                            # no database needed
AXA_TEST_DB_URL=postgres://… cargo nextest run --run-ignored all
```

| Requirement | Test                                                                      |
| ----------- | ------------------------------------------------------------------------- |
| §3 table    | `tests/main/api.rs` `the_table_holds_only_a_document_bundle_with_an_entry_array` |
| S-API-1     | `tests/main/api.rs` `a_body_that_is_not_json_is_refused`, `json_input_matches_the_shared_reader_boundaries`, `a_body_with_a_nul_character_is_refused`, `a_document_its_id_makes_too_large_is_refused` |
| S-API-2     | `src/ips.rs` tests; `tests/main/api.rs` `a_non_ips_body_is_refused_with_a_pointer` |
| S-API-3/4/6 | `tests/main/api.rs` `every_example_round_trips` (all five IG examples)         |
| S-API-5     | `tests/main/api.rs` `an_id_this_service_never_issues_is_not_found`             |
| S-API-7/8/9 | `src/routes.rs` tests; `tests/main/api.rs` `list_field_limits_count_bytes_and_leave_the_document_intact`, `a_list_names_a_patient_only_when_one_entry_is_meant`, `a_list_pages_newest_first_and_shows_only_what_a_list_needs`, `a_list_refuses_a_count_or_cursor_it_does_not_understand`, `list_reference_url_and_id_limits_count_bytes`, `the_list_query_runs_under_a_30_second_statement_limit`; viewer `service.test.ts` (the same limits); `tests/main/auth.rs` `a_read_that_cannot_be_logged_sends_nothing` |
| S-HEALTH-1  | `tests/main/api.rs` `liveness_answers_without_a_database`, `readiness_answers_once_migrated`, `readiness_and_startup_fail_while_a_migration_is_pending`; `tests/main/binary.rs` `health_asks_where_start_listens_in_production_too`, `start_and_health_agree_in_production_with_no_binding` |
| S-PQC-1     | `src/crypto.rs` `only_a_provider_that_prefers_the_hybrid_is_accepted`    |
| S-PQC-3     | `tests/main/crypto.rs` `the_postgres_connection_offers_the_hybrid_first_and_still_a_classical_group` |
| S-SAFE-1    | `src/auth.rs` `only_this_computer_may_be_listened_on`; `tests/main/binary.rs` `the_service_refuses_to_listen_beyond_this_computer`, `health_asks_where_start_listens_in_production_too` |
| S-SAFE-2    | `tests/main/binary.rs` `the_logs_carry_no_document_content` (the built binary at `trace`, and the `422` of a broken constraint); `tests/main/auth.rs` `a_key_that_cannot_be_checked_lets_nothing_in` (`503`), `a_read_that_cannot_be_logged_sends_nothing` (`500`) |
| S-AUTH-1    | `tests/main/auth.rs` `every_fhir_route_needs_a_key_and_health_does_not`, `a_key_that_cannot_be_checked_lets_nothing_in` |
| S-AUTH-2    | `tests/main/auth.rs` `only_the_current_key_is_let_in_and_only_its_hash_is_kept`; `tests/main/binary.rs` `key_new_prints_only_the_key_and_stores_no_secret`, `the_tasks_are_listed_without_a_database_and_there_is_no_worker`, `a_task_with_an_argument_is_refused` |
| S-AUTH-3, S-AUDIT-1 | `tests/main/auth.rs` `the_owner_does_everything_and_every_access_is_logged`, `a_read_that_cannot_be_logged_sends_nothing`, `a_change_that_cannot_be_logged_is_undone` |
| S-WEB-4     | Viewer `remote.test.ts`; `pnpm run test:e2e:service` (viewer)             |
| S-WEB-1     | `src/auth.rs` `a_wildcard_origin_is_refused_among_others_too`; `tests/main/binary.rs` `a_wildcard_cors_origin_is_refused_at_boot` |
| Routes      | `tests/main/api.rs` `route_census_matches_the_spec` (the exact set)            |
| §7.1        | `src/store.rs` `a_status_that_fits_the_column_is_kept_and_one_that_does_not_is_refused`; `tests/main/binary.rs` `a_malformed_setting_is_refused_and_never_replaced_by_its_default`, `a_name_another_tool_sets_warns_and_does_not_stop_development` |

S-WEB-2 and S-SAFE-3 are Axa's behaviour, proven by Axa's own tests; the
service checks them by hand (see tasks P1-T6).
