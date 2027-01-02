---
name: international-patient-summary-maintainer-skill
description: Maintain the international-patient-summary multi-project repository - the locales and website, the Svelte viewer (frontend), the Rust Axum service (backend), the Swift iOS app, the Kotlin Android app, and the shared app translations - following the spec-driven rules in AGENTS.md, the supply-chain policy, per-project verify commands, CI workflows, and the site publish script. Use when changing any of these projects, adding a locale or translation, bumping dependencies, preparing a mobile release, or reviewing a PR. Not for end-user help with opening an IPS - see international-patient-summary-skill.
---

# international-patient-summary maintainer skill

A monorepo of six projects plus shared specs. **Spec-driven**: each project's
`spec/index.md` is its source of truth.

## Read first

- Root `AGENTS.md` (`CLAUDE.md` is just `@AGENTS.md`): rules for every project, supply-chain policy, verify commands.
- The project's own `AGENTS.md` before touching it: `international-patient-summary-ui-with-svelte/`, `-service-with-axum/`, `-app-with-swift/`, `-app-with-kotlin/`. The translations project has only a README; the website has a README and Makefile.
- `spec/`: cross-project specs (`post-quantum-cryptography` with `inventory.md`, `data-flow`, `fixtures` with `readers.json`, `clinical-reading` (proposed rules), `licenses`, `locales-for-global-sharing-with-svelte`).
- Root `plan.md` (mobile release plan) and `tasks.md` (release checklist and open audit findings: what is left waits on clinical wording, language review and device checks); per-project `plans.md`/`tasks.md`/`CHANGELOG.md`; `llms.txt`/`llms.json` at root and in each project.

## Rules (from AGENTS.md; confirm there)

- A behavior change ships a spec edit, a code edit, and a test edit in one commit, and updates `plans.md`/`tasks.md` (and `spec/data-flow/index.md` when what any project holds or sends changes).
- Always keep laboratory result precision and display full precision: `4.00` is never stored, exported, or shown as `4` (viewer F-VIEW-8, mobile M-VIEW-4).
- Readers agree: `spec/fixtures/readers.json` holds cases the viewer, both apps, and the service list must read alike.
- Cryptography follows `spec/post-quantum-cryptography/index.md`: no custom crypto, no pinned key exchange groups, no "quantum-safe" claim; keep `inventory.md` passing `python3 tools/check_crypto_inventory.py`.
- Frontend and backend share one API contract: service spec section 4 and viewer spec section 6.8 (`src/lib/service/`). Change together.
- One IPS check everywhere: service S-API-2, viewer `checkIps`, both apps' M-CHECK-1 (same order, codes, pointers).
- The two mobile apps share spec sections 1-7 word for word; change both. After changing an English string: `python3 translations.py source`, add the string to every `languages/*.json` (`python3 translations.py missing` lists them), then `python3 translations.py generate` (run in `international-patient-summary-app-translations/`).
- Patient data is never sent anywhere it was not asked to go and never logged. Web viewer: memory only. Apps: on device only, encrypted at rest, out of backups. The tour uses only published fictional examples.
- Supply chain: pnpm enforces a two-day minimum release age; Cargo's two-day minimum publish age is set in your own Cargo configuration, not by the repository (without it, check crates.io publish dates); never disable either; exempt only an exact version the user names (`pnpm-workspace.yaml` `minimumReleaseAgeExclude`; for Cargo lock that crate alone). Dependabot (`.github/dependabot.yml`) uses the same two-day cooldown weekly.
- Toolchains: Rust edition 2024, `rust-toolchain.toml` pins `1.101.0` (`rust-version = "1.99"`, stable minus two); Axa `0.31`, Postgres `19`; Node 26, pnpm 12 (viewer) and pnpm 11 (website), TypeScript 6; iOS Swift 6 mode; Android Kotlin only, versions in `gradle/libs.versions.toml`.
- Keep each `AGENTS.md` under 40 kB; keep `llms.txt`/`llms.json` current when files, commands, or features change.
- **Commit or push only when asked.** `origin` pushes to GitHub, GitLab, and Codefloe.

## Verify (per project; CI runs these on PRs and on main pushes touching the folder)

```sh
# cross-project
python3 tools/check_crypto_inventory.py
python3 international-patient-summary-app-translations/translations.py check
# viewer
cd international-patient-summary-ui-with-svelte && pnpm run lint && pnpm run check && pnpm test && pnpm run test:e2e
# viewer against the real service (IPS_E2E_DB_URL: throwaway Postgres 19 database)
cd international-patient-summary-ui-with-svelte && pnpm run test:e2e:service
# service (AXA_TEST_DB_URL: Postgres 19 role that may create databases)
cd international-patient-summary-service-with-axum && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo nextest run --run-ignored all
# website
cd international-patient-summary.github.io && pnpm run lint && pnpm run check && pnpm run build && pnpm test && pnpm run test:e2e
# iOS
cd international-patient-summary-app-with-swift/IPSKit && swift test && cd .. && xcodebuild test -project IPSApp.xcodeproj -scheme IPSApp -destination 'platform=iOS Simulator,name=iPhone 18 Pro Max' CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO
# Android (Lily at the revision android-check pins; the root AGENTS.md "Verify" shows how)
cd international-patient-summary-app-with-kotlin && ./gradlew testDebugUnitTest assembleDebug lintDebug
```

Workflows in `.github/workflows/`: `viewer-check`, `service-check`, `viewer-service-check`, `ios-check`, `android-check`, `site-check`, `publish-site`, `mobile-parity`, `crypto-inventory`, and `codeql`. `make ci-minimum-supported-rust-version` runs `bin/make-ci-minimum-supported-rust-version` (Rust N-2 and N-1); `make test-benchmarks` runs the service's criterion benchmarks (`benches/ips.rs`); `make test-coverage` runs cargo-llvm-cov over every test (needs `AXA_TEST_DB_URL`).

## Website, locales, publish

- Locale content is `locales/<code>/index.md` (`<language>-<region>` codes; 127 locales; 65 mobile app languages in `international-patient-summary-app-translations/`); the site vendors it into `international-patient-summary.github.io/content/` with `make sync` (`SOURCE=...` to override). `content/` and `static/assets/themes/` are generated; change upstream and re-sync. Build writes per-locale search indexes (`search-index.json` manifest + `search-index/<locale>.json`), Schema.org JSON-LD entity markup (including the FAQ visible on About), `llms.txt`/`llms.json`, and `sitemap.xml`.
- Publish the site with `bin/publish [--dry-run]`: it refuses uncommitted changes under the site folder or `locales/`, runs a deterministic `git subtree split`, and pushes the split to the site repository's `main` (`SITE_REMOTE` overrides). CI does the same through `publish-site.yml` on pushes touching the site; `make publish` in the site folder is the local wrapper.
- Local service dev: `compose.yml` gives Postgres 19 on loopback; `cargo run -- task key-new` makes the access key; use podman, not Docker Desktop.

## Release and versioning

Projects are versioned together (currently `0.2.11`, recorded in each `CHANGELOG.md`); the service is on crates.io (`cargo publish` from its folder, only when the owner asks, from a commit on `main` whose checks passed: a published version cannot be replaced), `package.json` keeps `"private": true`, and `bin/publish` publishes the website. Mobile release gating is `tasks.md`: translations are marked needs-review until the clinical language review (M-I18N-2) and a screen-reader walkthrough are recorded; run both apps' section 9 device checklists on release candidates; verify signing and store privacy declarations. Record builds with fictional data only.

## Pitfalls

- Stage changes intentionally by path; do not stash or discard unrelated uncommitted edits in the working tree.
- Changing one mobile app's shared spec section or string without the other fails `mobile-parity`.
- Hand-editing vendored site content, generated catalogs, or `source.json` is overwritten.
- The root `README.md` is minimal ("work in progress"); trust `AGENTS.md` and the specs.
- Never log or commit real patient data.
