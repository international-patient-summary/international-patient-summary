# AGENTS.md

Guidance for AI agents (and people) working on this repository.

Read first: [spec/index.md](spec/index.md) (what), [plans.md](plans.md)
(how), [tasks.md](tasks.md) (the checklist). The spec is the source of truth;
a change in behaviour carries a spec edit, a code edit, and a test edit in the
same commit.

This is the backend; [`../international-patient-summary-ui-with-svelte`](../international-patient-summary-ui-with-svelte/)
is the frontend. A change that affects what the viewer fetches is checked
against that project's spec.

## Rules

- Axa is a library: `main.rs` stays ordinary Axum. No route macros, no DI
  container, no database abstraction. Read the Axa skill
  (`skill/axa-skill/SKILL.md` in the `axa` crate) before using a new Axa API.
- Handlers return `axa::Result`. Use `not_found()` and `Error::CustomError`
  with an `ErrorDetail` code; never build error text from a database error.
- SQL lives in `src/store.rs` and binds every value. The IPS check lives in
  `src/ips.rs` and stays free of HTTP and database code.
- Never log or echo document content, patient names, or identifiers. Ids only.
- Every Bundle answer has `Cache-Control: no-store`.
- This is a personal store for one person on their own computer. Do not add
  users, accounts, roles or sharing, and never listen beyond loopback (spec
  S-SAFE-1). Never add a way in without the access key, and never make a
  `/fhir` path public. The key is never logged or stored; only its hash is.
- Every handler that touches a document id writes `store::log_access` (spec
  S-AUDIT-1): in the change's transaction, or before a read is sent.
- Raise any new dependency or Axa feature with the user first.
- The viewer's backendless tour mirrors this API (spec S-WEB-3): change
  `../international-patient-summary-ui-with-svelte/src/lib/service/` and its
  spec §6.8 with any change to spec §4.
- `rust-version` is stable minus two (1.98 while stable is 1.100), checked
  by the `msrv` CI job. Bump both together.
- `Cargo.lock` is committed. This machine's Cargo enforces a minimum publish
  age; do not override it for anything the user has not named.

## Checked arithmetic

Production code follows the Rust checked arithmetic rules (RCA-*): no plain
operators, `as`, indexing, `unwrap` or `expect` on external figures, and no
`saturating_*`, `wrapping_*`, `clamp` or `unwrap_or_default`. `Cargo.toml`
`[lints.clippy]` and `clippy.toml` enforce them, and release builds keep
`overflow-checks`. `unwrap_or`, `unwrap_or_else`, `map_or` and `map_or_else`
are allowed when the fallback is declared, in range and cited in a comment
(RCA-NONE-2, RCA-NONE-3); an exception is `#[expect(lint, reason = "...")]` on
one item (RCA-EXC-6), never `#[allow]`. An input outside its range is an
error, never clamped or replaced by a default (RCA-IN-2); a default applies only
to an input that is absent (RCA-IN-3). Spec §7.1 declares the figures.

## Verify before you finish

```sh
cargo fmt --all --check
cargo clippy --all-targets -- -D warnings
cargo nextest run                       # no database needed
AXA_TEST_DB_URL=postgres://… cargo nextest run --run-ignored all
```

All must pass. From the repository root, `make ci-minimum-supported-rust-version` checks
Rust N-2 and N-1, `make test-benchmarks` runs `benches/ips.rs`, and `make test-coverage`
measures coverage (98.6% of lines on 2026-12-10).
