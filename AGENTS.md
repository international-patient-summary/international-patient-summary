# AGENTS.md

Guidance for AI agents (and people) working anywhere in this repository. Each
project has its own `AGENTS.md` with its rules; read it before changing that
project.

## Projects

| Folder                                            | What                                                                                  | Rules                                                         |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| `locales/<code>/index.md`                         | The one-page IPS introduction, in 127 locales                                         | Content; the website vendors it                               |
| `international-patient-summary.github.io/`        | The website (SvelteKit 3, Lily Design System, GitHub Pages), published by `bin/publish` | its `README.md`                                             |
| `international-patient-summary-ui-with-svelte/`   | The viewer, the **frontend** (Svelte 5, SvelteKit 3, Lily), with a backendless tour   | [its AGENTS.md](international-patient-summary-ui-with-svelte/AGENTS.md)   |
| `international-patient-summary-service-with-axum/` | The service, the **backend** (Rust, Axum, Axa 0.33, sqlx, Postgres)                  | [its AGENTS.md](international-patient-summary-service-with-axum/AGENTS.md) |
| `international-patient-summary-app-with-swift/`   | The iOS app (Swift, SwiftUI first, UIKit fallback)                                     | [its AGENTS.md](international-patient-summary-app-with-swift/AGENTS.md)   |
| `international-patient-summary-app-with-kotlin/`  | The Android app (Kotlin, Jetpack Compose)                                              | [its AGENTS.md](international-patient-summary-app-with-kotlin/AGENTS.md)  |
| `international-patient-summary-app-translations/` | Both mobile apps' translations (65 languages) and the script that writes them in       | [its README.md](international-patient-summary-app-translations/README.md) |
| `spec/`                                           | Cross-project specifications (data flow, locales, …) and shared reader fixtures       |                                                               |

## Purpose

A **personal tool for one user**: it runs on a person's own mobile phone, or their
own computer. The user keeps their own summaries, and may keep family members'.
Do not add accounts, roles, multi-user access, hosted storage or third-party
sign-in.

## Rules for every project

- Specification-driven: each project's `spec/index.md` is its source of truth.
  A change in behaviour carries a spec edit, a code edit and a test edit in
  the same commit, and updates `plans.md`/`tasks.md` where they exist.
- The frontend and backend share one API contract: the service's spec §4 and
  the viewer's spec §6.8 (`src/lib/service/`). Change them together.
- Always keep laboratory result precision and always display the full
  precision: `4.00` is never stored, exported or shown as `4` (viewer spec
  F-VIEW-8, mobile spec M-VIEW-4).
- Readers agree: [spec/fixtures](spec/fixtures/index.md) holds the cases the
  viewer, both apps and the service's list must read alike; a new reading rule
  adds a case there.
- One IPS check everywhere: the service's S-API-2, the viewer's
  `checkIps`, and both mobile apps' M-CHECK-1 (same order, codes, pointers).
- The two mobile apps share spec §1–§7 word for word; change both. Their
  translations live in `international-patient-summary-app-translations/`:
  after an English string changes, run `translations.py source`, add the
  string to every `languages/*.json` (`missing` lists them), then `generate`.
- A change to what any project holds or sends also changes
  [spec/data-flow](spec/data-flow/index.md).
- The service listens only on loopback and lets in one access key (its spec
  S-SAFE-1, S-AUTH-2).
- Patient data is never sent anywhere it was not asked to go, and never
  logged. The web viewer keeps it in memory only. The mobile apps keep it on
  the device only, encrypted at rest under a key that never leaves the
  device, out of backups and device transfer (their spec M-STORE); nothing
  else persists it. The tour uses only published, fictional examples.
- Supply chain: pnpm enforces a two-day minimum release age. Cargo's two-day
  minimum publish age cannot be set by the repository: each developer's own
  Cargo configuration enforces it, or check the publish date on crates.io before
  changing `Cargo.lock`. Never disable either; exempt only an exact version the
  user names (`pnpm-workspace.yaml` `minimumReleaseAgeExclude`; for Cargo,
  lock that crate alone). The owner exempted every `@lilydesignsystem` npm
  package on 2026-12-18. Dependabot uses the same two-day cooldown.
- Cryptography follows [spec/post-quantum-cryptography](spec/post-quantum-cryptography/index.md):
  no cryptography of our own, no pinned key exchange groups, no "quantum-safe"
  claim. A new cryptographic dependency is named in its
  [inventory](spec/post-quantum-cryptography/inventory.md), which
  `python3 tools/check_crypto_inventory.py` checks.
- Rust: edition 2024, `rust-version` stable minus two. Node 26, pnpm 12
  (viewer) and pnpm 11 (website), as each `packageManager` pins, TypeScript 6
  (TypeScript 7 waits for typescript-eslint support). iOS: Swift 6
  mode, deployment target current iOS minus two majors. Android: Kotlin only,
  versions in `gradle/libs.versions.toml`, each at least two days old.
- Keep each `AGENTS.md` under 40 kB, and `llms.txt`/`llms.json` current when
  files, commands or features change.
- Commit or push only when asked. `origin` pushes to GitHub, GitLab and Codefloe.

## Verify

GitHub runs only the root `.github/workflows/`: `viewer-check`, `service-check`,
`ios-check`, `android-check`, `site-check` and `publish-site` run these on pull
requests and on pushes to `main` that change their folder;
`viewer-service-check` runs the two together, `crypto-inventory` checks the
cryptography inventory and tests `tools/`, and `codeql` analyses every language.
Each check fails below its line coverage limit (`tools/check_coverage.py` reads
the apps' reports). On mobile app or
translation changes, `mobile-parity` also compares the shared specs and
regenerates the catalogs.

```sh
# viewer
cd international-patient-summary-ui-with-svelte && pnpm run lint && pnpm run check && pnpm test && pnpm run test:e2e
# viewer against the real service (IPS_E2E_DB_URL: a throwaway Postgres database; CI: viewer-service-check)
cd international-patient-summary-ui-with-svelte && pnpm run test:e2e:service
# service (AXA_TEST_DB_URL: a Postgres role that may create databases)
cd international-patient-summary-service-with-axum && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo nextest run --run-ignored all
# website
cd international-patient-summary.github.io && pnpm run lint && pnpm run check && pnpm run build && pnpm test && pnpm run test:e2e
# iOS app (if no simulator matches, add its OS, such as `,OS=27.2`: `xcrun simctl list devices available`)
cd international-patient-summary-app-with-swift/IPSKit && swift test && cd .. && xcodebuild test -project IPSApp.xcodeproj -scheme IPSApp -destination 'platform=iOS Simulator,name=iPhone 18 Pro Max' CODE_SIGN_IDENTITY=- CODE_SIGNING_REQUIRED=NO
# Android app
cd international-patient-summary-app-with-kotlin && ./gradlew testDebugUnitTest assembleDebug lintDebug
# If your Lily checkout has moved past the revision android-check pins (Gradle then refuses
# "multiple versions of the Android Gradle plugin"), build against a copy of that revision;
# ANDROID_HOME must name the SDK. Your checkout is not changed.
cd international-patient-summary-app-with-kotlin && pin=$(sed -n 's/^ *ref: \([0-9a-f]\{40\}\).*/\1/p' ../.github/workflows/android-check.yml) && copy=$(mktemp -d) && git -C ~/git/lilydesignsystem/lily-design-system archive "$pin" lily-design-system-kotlin | tar -x -C "$copy" && ./gradlew -Plily.dir="$copy/lily-design-system-kotlin" testDebugUnitTest assembleDebug lintDebug
# Android smoke test (optional; needs a running emulator or phone)
cd international-patient-summary-app-with-kotlin && ./gradlew connectedDebugAndroidTest
```
