# International Patient Summary service with Axum — Plan

Plan for `international-patient-summary-service-with-axum`, the backend for
the [`international-patient-summary-ui-with-svelte`](../international-patient-summary-ui-with-svelte/)
frontend.

- Specification: [spec/index.md](spec/index.md), the source of truth for
  *what*. This plan says *how and in what order*.
- Checklist: [tasks.md](tasks.md).

Revision: 2026-12-05 (single owner on their own computer). Initial 2026-11-15.

## Audit follow-up, 31 December 2026

Read the settings one way for every command, `health` included, and refuse
what Axa would only warn about. Limit every list field that carries the
document's own text, in SQL and in the viewer's `listingOf` alike. Give each
promised behaviour a test that fails without it.

## Reader checks, 29 December 2026

Check that the server and socket options survive when a binary test selects its own database.

Check the version before choosing between a literal URL and the same
URL without its history suffix. Test ties and malformed target fields
against the shared patient cases.

Keep the JSON parser's input limits in sync with the viewer and both apps.
Use the router to distinguish JSON decoding errors from IPS refusals.
Match the viewer's hyphenated v4 ids for reads, deletes and cursors.
Verify list field byte limits independently of full document retrieval.

## Second audit review, 28 December 2026

Match only complete relative references by base or ID. Check the timeout
responses of the configured middleware for reads and writes. Keep the viewer
in sync with the possible commit after a timed-out write.

## Audit follow-up, 26 December

Use the startup configuration for the redacted report. Share the SQL
resource identity pattern and test listing bounds and Unicode subject
validation alongside the viewer and mobile readers.

## Goal

A person keeps their summaries (and family members', if they choose) on their own
computer: stored once, they come back exactly as they went in, and nobody else can
reach them.

## Key decisions

| Decision      | Choice                                                    | Why                                                                                     |
| ------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Framework     | Axum 0.8 with Axa 0.31                                    | Requested; Axa gives health, config, errors, middleware, shutdown, CLI without a framework |
| Database      | Postgres through sqlx 0.9, `axa` feature `postgres-sqlx`  | Requested; sqlx is Axa's preferred database path                                        |
| SQL           | Runtime-checked `sqlx::query`, not `query!` macros        | Builds with no database at compile time; three queries do not need the macros          |
| Storage       | Whole Bundle as `json`, one row per document              | The viewer needs the document, not a relational model of it                            |
| Ids           | Server-issued v4 UUIDs, written into `Bundle.id`          | Unguessable; FHIR servers own resource ids                                              |
| API shape     | `/fhir/Bundle` paths, `application/fhir+json`             | Familiar to FHIR tools; the viewer's URL loader opens it as-is                         |
| Local TLS     | No certificate; viewer permits literal loopback HTTP in development only | Keeps production HTTPS-only without local certificate setup                            |
| Validation    | Structural IPS gate (spec §4.1), not profile validation   | Matches what the viewer can display; profile validation is a separate, heavy concern   |
| Errors        | RFC 9457 problems from Axa, not FHIR `OperationOutcome`   | One error format across the service; revisit if a FHIR client needs `OperationOutcome` |
| Auth          | An `axa::api_tokens` access key, only its hash stored     | No identity server to run; replaces Keycloak, PASETO and the role policy (2026-12-05) |
| Users         | One owner, one access key, loopback only (2026-12-05)     | A personal store: accounts, roles and an identity server only add ways in             |
| Layout        | `lib.rs` builds everything; `main.rs` only wires it       | Tests use the same router and context as production                                    |

## Phases

### Phase 1 — Scaffold and the document API (done)

Crate, migration, `POST`/`GET`/`DELETE /fhir/Bundle`, the IPS gate, health
with a migrations check, production refusal, unit and request tests (the
five IG examples as fixtures), compose file for local Postgres, CI.

### Phase 2 — Viewer integration (done)

The viewer accepts `http:` only for literal loopback hosts in development
builds (viewer F-LOAD-3); deployed builds remain HTTPS-only. Its Service page takes
the access key, lists, opens and deletes summaries, and "Save to service" stores one
(viewer spec §6.10).

### Phase 3 — Authentication (done)

2026-11-17: Keycloak and PASETO with roles, and the access log. 2026-12-05:
replaced by one owner and one access key (spec §6.1); the access log stays.
Nobody else is a user, so there is nothing to decide about who reads whose
summary.

### Phase 4 — Listing (done, but for one decision)

`GET /fhir/Bundle` with Axa's `cursor-pagination` (no totals), of the owner's documents. To decide (P4-T2): `Bundle.identifier` uniqueness, so a
re-sent document is a `409` rather than a duplicate.

### Phase 5 — Operations

Done: the list query stops after 30 seconds, and [deployment.md](deployment.md) has the backup
and restore steps. To decide (P3-T6, P5-T2): retention of stored records and the access log. The container image was
removed (2026-12-05): it had to listen on every interface.

## 25 December 2026 audit

Normalise the subject reference once per document and limit the list query’s relative lookup to references without a scheme or network authority.
