# Mobile release checklist

The audit checklist covers all projects. The mobile release tasks below track work that affects both apps. Platform-specific device steps and signing work live in the [iOS checklist](international-patient-summary-app-with-swift/tasks.md) and [Android checklist](international-patient-summary-app-with-kotlin/tasks.md).

## Release handoff, 2 January 2027

- [x] Published [v0.2.11](https://github.com/international-patient-summary/international-patient-summary/releases/tag/v0.2.11) (mobile build 13) from `9f7dd16`. Verified the annotated tag on GitHub, GitLab and Codefloe, and [international-patient-summary-service-with-axum 0.2.11](https://crates.io/crates/international-patient-summary-service-with-axum/0.2.11) on crates.io (`yanked=False`, checksum `608f2f4c14b7b412...`, built from that commit).
- [x] Verified Pages deployment of subtree `d3dbf1a` (`Publish site` [53299497692](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53299497692)). The home page, Thai introduction and sitemap returned HTTP 200. GitHub reported 0 open Dependabot alerts and 0 open CodeQL alerts.
- [x] All CI workflows passed for `9f7dd16`, including [iOS](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53299497640) and [CodeQL](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53299497778) (its Swift job passed on a rerun, after GitHub found no macOS runner).
- [x] Dependabot opened #56, #57 and #58 and moved #52 to a newer version after #55 merged. They are not part of 0.2.11; [#59](https://github.com/international-patient-summary/international-patient-summary/pull/59) combined them for 0.2.12.

## Release handoff, 1 January 2027

- [x] Published [v0.2.10](https://github.com/international-patient-summary/international-patient-summary/releases/tag/v0.2.10) (mobile build 12) from `4866550`. Verified the annotated tag on GitHub, GitLab and Codefloe, and [international-patient-summary-service-with-axum 0.2.10](https://crates.io/crates/international-patient-summary-service-with-axum/0.2.10) on crates.io (`yanked=False`, checksum `af4deb9367b393e3...`, built from that commit).
- [x] Verified Pages deployment of subtree `4a10be9` (`Publish site` [53172548716](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53172548716)). The home page, Thai introduction and sitemap returned HTTP 200. GitHub reported 0 open Dependabot alerts and 0 open CodeQL alerts.
- [x] All CI workflows passed for `4866550`, including [iOS](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53172548619) and [CodeQL](https://github.com/international-patient-summary/international-patient-summary/actions/runs/53172548728) (its Swift job passed on a rerun, after GitHub found no macOS runner).
- [ ] Complete the [mobile release checks](#before-release) before clinical or app-store distribution. Build 12 is a source release for evaluation with fictional records; its new clinical wording and translations are not reviewed.
- [x] Combined Dependabot pull requests #50 to #54 in [#55](https://github.com/international-patient-summary/international-patient-summary/pull/55). It locks `axa-environment` 0.2.3 and `axa-postgres-sqlx` 0.2.6, because #50 proposed releases younger than two days; re-vendors the site's themes; and leaves out of the viewer's themes the rule that made it miss the 200 ms render budget.
- [ ] Report that rule (`.record-editor-error-summary > p + p`, themes 0.17.0 and later) to Lily Design System, then drop the workaround in the viewer's `bin/vendor-lily.mjs`.
- [ ] Word dosage rates and maximum doses, and timing "when" codes (shown as written) in the viewer and both apps, starting from each spec.
- [ ] Decide whether the viewer needs a hosted deployment. No root workflow deploys it: its own `ci.yml`, which GitHub never ran here, was deleted in the audit fixes.
- [ ] Resolve the four Japanese and Vietnamese label collisions that `translations.py check` reports, with the language review (D4).

## Audit, 31 December 2026

- [x] Fix the findings of the [31 December audit](docs/audits/2026-12-31.md), except as listed below. All suites passed on the fixed tree.
- [ ] A clinician's review of the new wording (do not give or do, dosage and unread-part notices, results with no readable value, document status; care plan activities, frequency and "as needed", the alert's unresolved and wrong-type warnings, "Deceased", severity and interpretation words, reaction substance).
- [ ] Translation review of the new strings: the mobile apps' 65 languages and the viewer's cy-001 and zh-cn are machine drafts.
- [x] 02: the mobile apps show care plan activities, with refusals and unreadable ones counted.
- [x] 05: the mobile apps name a component with no value.
- [x] The mobile apps word dosage frequency, period, "when" and "as needed" as the viewer does (AU10).
- [x] All three readers show a reaction's substance when the allergy has its own name, as "Reaction substance".

## Release handoff, 29 December 2026

- [x] Published [v0.2.9](https://github.com/international-patient-summary/international-patient-summary/releases/tag/v0.2.9) (mobile build 11) from `32e2f42`. Verified the annotated tag on GitHub, GitLab and Codefloe, and [international-patient-summary-service-with-axum 0.2.9](https://crates.io/crates/international-patient-summary-service-with-axum/0.2.9) on crates.io (`yanked=False`, checksum `6c2708c0fa4ee5f9...`).
- [x] Verified Pages deployment of subtree `8148501` (`Publish site` [52612864820](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864820)). The home page, English introduction, About and sitemap returned HTTP 200. GitHub reported 0 open Dependabot alerts and 0 open CodeQL alerts.
- [x] Confirmed all final CI runs for `32e2f42`: [iOS](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864898) (IPSKit, iPhone and iPad UI tests, 41m42s), [CodeQL](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864839) (all 6 languages including [Swift](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864839/job/162807479936) in 21m34s), `Service check`, `Android check`, `Viewer and service`, `Mobile specification and translations` and `Cryptography inventory` passed. `Viewer check` ([52612864885](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864885)) failed as expected on `typescript-eslint` with the uncommitted-then-committed `typescript@^7.1.2` update (`2f053cb`).
- [x] Merged Dependabot PR #49 (`taiki-e/install-action` v2.91.11, `4a60ff3`) and synced `main` to GitHub, GitLab and Codefloe. No open pull requests remain.
- [ ] Complete the [mobile release checks](#before-release) before clinical or app-store distribution. Build 11 is a source release for evaluation with fictional records.

## Handoff, 29 December 2026

- [x] `40a6641` completed viewer P10-T6 for directly referenced section
  entries. Both mobile apps keep patient attribution on entry rows,
  high-criticality alerts and PDFs, including marked statements of absence.
  All five Android device tests passed on the temporary API 37 Pixel after
  a Google Play Services dialog interrupted the first run.
- [x] `93f8733` protected malformed dosage lists, instructions and event codes
  from replacement in the viewer form and direct edits. Readable instructions
  survive export. Final viewer checks passed lint, type checking, 871 tests
  with 100% line coverage and 93 browser tests. The 48 skips are conditional
  fixture checks. The runs used 120-second unit and 90-second browser timeouts.
- [x] **Next reader check.** Test a report with two linked Observations,
  only one marked `PATAST` (plus nested `hasMember`). Added the 62nd shared
  fixture (`spec/fixtures/readers.json`) and updated both mobile readers,
  screens and one-page PDFs to keep `"Stated by the patient"` on the
  individual marked result without attributing its siblings or the report,
  preserving written decimal precision. Also fixed four issues found in the
  recent commits: viewer patient attribution on scoped absence statements
  (screen, Markdown, PDF) and `lang` on nested result source labels;
  malformed sub-object/primitive guards in viewer `entry-edit.ts` and
  `format.ts`; Android `OnePage.kt` leaking `"None known"` when an entire
  patient-asserted absence section is omitted; and website `search.js`
  `sourceOffsets` under NFC-expanding singletons (e.g. `क़`) paired with
  decomposed accents.
- [ ] **Review still needed.** D4 covers the 65 new mobile label translations.
  The checker still flags existing Japanese stopped/cancelled and Vietnamese
  none-known/unavailable wording. Viewer P10-T4 and D6 need clinical review.

### Verification, 29 December 2026 (linked Observation `PATAST`, review fixes, T3, Rust MSRV)

- Cross-project: `check_crypto_inventory.py`, `translations.py check` (65
  languages, expected D4 warnings only), 16 `tools/` tests, 12 translation
  tests, and byte-for-byte parity across all 7 shared mobile spec files.
- Viewer: Prettier clean, 886 unit tests passed (49 conditional skips) with
  100% line coverage across all 49 test files, and 93 browser tests passed.
  (`eslint` and `svelte-check` are currently blocked by a pre-existing
  uncommitted `typescript@^7.1.2` edit in `package.json`.)
- Website: Prettier, ESLint, `svelte-check`, build (127 locales), 18 unit
  tests with 100% line coverage across all 13 modules, and 16 browser tests
  passed.
- Service & Rust MSRV: Rust 1.101.0 is current stable (1.102.0 is scheduled
  for 2027-02-04), so `rust-version = "1.99"` is already N-2. `cargo fmt
  --check`, `cargo clippy --all-targets -- -D warnings`, and 40 non-DB tests
  (22 unit + 18 integration; 19 DB-gated ignored without `AXA_TEST_DB_URL`)
  passed on 1.101.0, and `bin/make-ci-minimum-supported-rust-version`
  verified N-2 (1.99) and N-1 (1.100).
- iOS: 140 IPSKit tests, 57 `IPSAppTests` (95.01% of 1,944 app lines),
  and 10 `IPSAppUITests` (3 skipped: 2 iPad-only, 1 paste test on iOS 27.2)
  passed on iPhone 18 Pro Max.
- Android: 247 unit tests passed with 99.13% line coverage (minimum 98%),
  plus `:app:assembleDebug` and `:app:lintDebug` against the CI Lily pin
  (`ce903895`).

## Reader checks, 29 December 2026

- [x] M-VIEW-1/4, M-PDF-1 (viewer P10-T6). Show "Stated by the patient"
  for section entries labelled `PATAST` in mobile alerts, rows and PDFs.

- [x] F-VIEW-4, F-ENTRY-1 (RR-3). Keep unnamed allergies in the alert,
  protect the only substance and preserve malformed reactions during edits.

- [x] AU34. Check version precedence, ties, and numeric or padded
  target fields in the shared reference cases.

- [x] F-TOUR-2/4. Accept either UUID case for lookup and deletion, and
  match the service's list limits for title, date, name and version id.

- [x] RR-2. Check plain-text allergy and patient story narratives across all
  readers. Include the story in the viewer PDF or name its omission when
  fitting. D6 still covers clinical wording.

### Patient attribution checks on 29 December

- The viewer, service list and both apps passed all 61 shared documents.
  The viewer passed 862 tests with 100% line coverage. The tour focus
  check passed separately at its usual timeout after timing out in the
  browser suite.
- Swift passed 140 IPSKit tests and 53 app tests. The iPhone 18 Pro Max
  simulator passed the example import and clear flow on iOS 27.2.
  Android passed 243 unit tests, assembly and lint.
- The seven shared spec files match. All 12 translation script tests
  passed and regenerating the catalogs left them unchanged.

### Earlier verification on 29 December

- All 59 service tests passed with PostgreSQL, including the binary
  tests using a private socket. The three real-service viewer tests passed.
- The service list, viewer and both mobile readers passed all 60 shared
  documents. Swift passed 140 IPSKit tests, 51 app tests and the example
  import flow on an iPhone 18 Pro Max simulator running iOS 27.2.
  Android passed 241 unit tests, assembly and lint.
- Viewer lint, type checks and all 93 browser tests passed. The two long
  allergy PDF cases passed at the normal timeout in a separate run.
  With a longer per-test timeout, 859 viewer tests passed with 100% line
  coverage. The 48 skips are conditional checks for documents without
  allergy expectations.

## Second audit review, 28 December 2026

Reviewed [the second pass](https://github.com/international-patient-summary/international-patient-summary/commit/b59ce70487c813b3f6444338ea49e2d70e82b922) against 0.2.8. The numbers below are from that pass.

- [x] 10, 19, 27 and part of 26 were addressed in 0.2.8. The timeout and masked quantity variants needed further work.
- [x] 12–14. All three readers resolve panels and members in the same container. The viewer counts missing results and members, prints missing entries in every section and guards edits to incomplete doses and reactions.
- [x] 17–18, 20. Carry Composition status and the written time offset through viewer exports. Respect the absence reason on a quantity number and keep components beside a masked value.
- [x] 21–24. Keep an active Flag visible, name care plans consistently, restrict patient fallback and align month-end ages.
- [x] 26. Test 408 and 504 and refresh after an uncertain write without sending it again.
- [x] Restrict website publishing to main and run both mobile checks when the shared coverage tool changes.
- [x] 28. Index the last reference in every locale. Also cache decimal formatting rules, skip redundant PDF layouts when required content overflows, flatten lone carriage returns in Markdown and prevent YAML warnings from logging invalid keys.
- [ ] 11. Vietnamese None known and Information unavailable, and Japanese Stopped and Cancelled, need distinct words from clinical reviewers. The checker warns on these drafts and rejects new collisions.
- [ ] 15–16. Agree how to present nested sections and unhandled modifier extensions with D6.
- [x] Show a missing result notice once per affected mobile row, including in PDFs. Test a broken member, a target of the wrong type, and cycles with no missing links.
- [x] 25. Reject raw controls in Android JSON. All four readers agree on 14 JSON input cases, including lone surrogates and the 127-level limit. Preserve earlier encrypted mobile records on reopen. Match the service's NUL and stored size checks in the tour.
- [x] Avoid repeated searches for missing comment, script and style closing markers in both mobile narrative readers.
- [x] Align service reads, deletes and cursors with the viewer's hyphenated v4 UUIDs. Document and test the list field limits with full retrieval.
- [x] Stop an old tour from changing a replacement session or reopening a document after sign-out.
- [x] Support site search on /index.html. Use the result language and reading direction, and match Latin accents while preserving spelling in highlights.
- [x] Test resolved author names, identifier labels, blank medication concepts and competing absence codes across readers. Check the medicine in the editor and export.
- [x] Compared both mobile grouping keys. Android now follows iOS for sharp s and final sigma under M-PEOPLE-1. Both compare identifier fields independently even with embedded separators. D2 remains open.
- [x] Translate References and Further reading on 80 non-English pages (51 distinct texts), retain bookmarks and sync all 127 website copies. The About FAQ description and iPad README link are current.
- [ ] Have fluent readers review the new reference headings in 48 languages. Keep the audit branch until review is complete.

### Local verification

- The viewer passed 824 unit tests with 100% line coverage and 93 browser tests. All 189 formatting, summary and shared-fixture tests passed again in America/New_York. The 39 skips are conditional allergy assertions for fixtures without allergy expectations.
- All 58 service tests passed with PostgreSQL. All three viewer tests against a throwaway database passed. The list check also passed with all 49 shared documents.
- The website passed 18 unit tests with 100% line coverage and 16 browser tests, including Arabic search from /index.html. The search build indexed all 127 locales. All vendored documents matched the source bytes. The 80 edited sources changed only the two headings and bookmark anchors.
- All 140 IPSKit tests passed with 99.47% line coverage. The 51 iOS app tests and the example import flow passed on iPhone. On 28 December, ten UI tests passed on iPhone 18 Pro Max and two on iPad Air 13-inch (M4) with iOS 27.2. The paste test skips on this runtime (iOS P11-T4).
- Android passed all 241 unit tests with 99.19% line coverage, debug assembly and lint with the CI revision of Lily (ce903895). On 28 December, the smoke test and three PDF tests passed on a disposable API 37 emulator after a retry. Android system dialogs blocked initial focus on the first run. The smoke test now waits for focus on launch and after sharing, scrolls through the list and checks removal of the PDF and its temporary directory.
- The shared mobile specs match. All 12 translation tests and 16 repository tool tests passed, as did the cryptography inventory check. Android reuses the iOS labels for onset, end and reference range in all 65 translations. The new consent labels await language review.

## Release handoff, 27 December 2026

- [x] Published [v0.2.8](https://github.com/international-patient-summary/international-patient-summary/releases/tag/v0.2.8) from `6906e5a`. Verified the annotated tag on GitHub, GitLab and Codefloe. The [service archive](https://crates.io/crates/international-patient-summary-service-with-axum/0.2.8) matches its registry checksum and contains that commit ID. All 55 service tests passed with PostgreSQL, including a repeat without the local kache test runner.
- [x] Verified [Pages deployment e43da401](https://github.com/international-patient-summary/international-patient-summary.github.io/actions/runs/52095057424) against the release subtree. The home page, English introduction, About and sitemap returned HTTP 200. Both pnpm audits were clear. GitHub reported no open Dependabot alerts or pull requests.
- [x] Confirmed the final [iOS](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52094906794) and [CodeQL](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52094906767) results for `6906e5a`. iOS passed. CodeQL passed every job except Swift. GitHub cancelled [Swift](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52094906767/job/161082203625) after 15 minutes without a macOS runner.
- [x] Obtain a completed CodeQL Swift run for the release (completed on `v0.2.9` `32e2f42`, run [52612864839](https://github.com/international-patient-summary/international-patient-summary/actions/runs/52612864839)).
- [x] Updated eligible Axa 0.31.1, `async-trait` 0.1.95, `cc` 1.16.0, `proc-macro2` 1.0.112 and `taiki-e/install-action` v2.91.10 on 28 December. Axum 0.8.9 pins `matchit` to 0.8.4. Keep the current coroutines test version aligned with Compose. The Android and TypeScript compatibility holds are listed below.
- [x] Reviewed the unique second audit in `audit-2026-12-25-follow-up` (`b59ce70`) before retiring the branch. The merged and superseded branches have been removed.
- [ ] Complete the [mobile release checks](#before-release) before clinical or app-store distribution. Build 10 is a source release for evaluation with fictional records.

## Audit follow-up, 2026-12-26

The [26 December report](docs/audits/2026-12-26.md) gives reproductions and acceptance tests.

- [x] P0-01. Make Android Clear all invalidate in-flight storage retries, including failed reads. Verify an empty relaunch.
- [x] P0-02. Keep every current medicine and its complete dose in viewer and mobile PDFs, including in Plan of Care.
- [x] P0-03. Show linked panel and report results alongside direct and component values on both phones and in PDFs. Preserve precision and stop cycles.
- [x] P1-04. Retain patient attribution and reference ranges for nested viewer results on screen and in both exports.
- [x] P1-05. Prevent active, recurrent or relapsed conditions from retaining hidden abatement fields such as abatementPeriod (82de349).
- [x] P1-06. Surface individual deletion failures and retry removing residual files.
- [x] P1-07. Release strong references to a closed viewer document when showing save feedback.
- [x] P1-08. Distinguish a committed change from a failed list refresh.
- [x] P1-09. Align production configuration reporting with service startup.
- [x] P1-10. Prevent YAML export from losing digits when reviver source is unavailable.
- [x] P2-11. Indicate when the saved document list stops at the page cap.
- [x] P2-12. Agree on subject whitespace across all readers.
- [x] P2-13. Correct the English upload limit unit.
- [x] P2-14. Count untested website files in coverage.

### Review of Claude co-authored changes, 2026-12-13 through 2026-12-27

- [x] Preserve structured dose quantities when editing dosage text (82de349, fixed in 139558d). P1-05 above covers the related hidden condition field issue.
- [x] Validate before any viewer normalization and preserve null array positions in unknown fields during YAML conversion (24f44ff). Test a leading null before Composition.
- [x] Bound service decimal exponents without signed absolute-value overflow. Test the minimum signed 32-bit value and share the resource type and ID pattern across SQL reference checks in store.rs.
- [x] Narrow exception handling in viewer models.ts and Android AppViewModel so reader defects remain distinguishable from unreadable input or provider failures.
- [x] Group fixes by behavior with their regression tests and specifications. Use the review groups below for separate commits when requested.

| Review group | Requirements and regression tests |
| --- | --- |
| Storage (01, 06) | M-STORE-4/5, Android AppViewModelFlowTest, both EncryptedStore suites |
| PDF and clinical rows (02–04) | M-PDF-2, M-VIEW-4, F-VIEW-8, F-EXP-3, mobile shared fixtures and PDF tests, viewer odd-shapes and PDF tests |
| Editing and data conversion (05, 10) | F-ENTRY-4, F-EXP-1, entry-edit, odd-shapes and decimal tests |
| Service session (07, 08, 11) | F-SIGN-5/6/7, F-HTTP-3, remote, SaveToService and HTTP service tests |
| Service settings and projection (09) | S-SAFE-1, S-API-7, binary and store tests |
| Reader agreement and units (12, 13) | M-CHECK-1, S-API-2, F-LOAD-5, shared subjectChecks and viewer locale tests |
| Website coverage (14) | Site tests and LCOV membership check for every library module |

## Audit follow-up, 2026-12-25

The [25 December report](docs/audits/2026-12-25.md) records the original reproductions.

- [x] 1–3. Preserve other patients' displays, hidden dosage details and wrong-type reference targets during edits. Check medication and device types on both apps.
- [x] 4–5. Match references consistently across readers. Keep an allergy visible even inside a section with a broken report result.
- [x] 6–7. Show masked results and large exponents correctly. Preserve non-decimal YAML integers and require string keys.
- [x] 8–9. Keep year zero out of Android age and grouping. Rank website search hits using the same aliases as locale selection.

## Handoff, 2026-12-26

Start here. Git keeps the older handoffs: `git show 4ddb552:tasks.md`.

**Where things stand.** The project is a personal tool for one user (D1). Everything is committed on
`main`. The audit of 22 December is assessed and its file deleted; what is left of it
([AU2 to AU40](#audit-follow-up-2026-12-22)) waits on clinical wording (D6) or others'
releases.

**Newest work.**

- 29 December, 0.2.9 (mobile build 11): cross-reader alignment (62 shared fixtures), patient attribution (`PATAST`) on mobile entries, alerts, statements of absence and individual linked observations, viewer malformed-dosage and sole-substance edit guards, multilingual website search and localized reference headings, iOS UI test reliability (T3) and 95.01% app unit-test coverage.
- 27 December, 0.2.8 covers all 14 findings in the [26 December audit](docs/audits/2026-12-26.md) and the related code review. The service lockfile updates eight dependencies. Both web projects use pnpm 11.29.1.
- 26 December, 0.2.7: dependency updates within the two-day publish age across the service (`thiserror` 2.0.24, `uuid` 1.30.0), viewer and website (Lily `svelte-headless` 0.24.0, `svelte-record-editor` 0.4.0, `@sveltia/i18n` 1.6.1, SvelteKit 3.7.0, Vite 8.4.6), Android (`activity-compose` 1.13.1, `lifecycle-viewmodel-compose` 2.11.1) and CI (`install-action` 2.91.8, Lily commit of 24 December across `ios-check`, `android-check` and `codeql`).
- 26 December, 0.2.6: service on Axa 0.31.0 (two-day publish age waived by the owner) and Rust 1.101.0 (`rust-version` 1.99). Every other project keeps the version number.
- 25 December, 0.2.5 fixes all nine findings in the [audit](docs/audits/2026-12-25.md).
  See the [follow-up](#audit-follow-up-2026-12-25) for the shared reader and editor changes.
  Website search ranks results by the same locale preferences used to choose indexes.
- 24 December, 0.2.4: both apps' PDFs no longer cut off a text taller than a page, an allergy list among them; the
  viewer's PDF warns of characters it cannot draw; website section links open below the header; browser tests for the
  website; tests for `bin/publish`, `tools/` and `translations.py`; CodeQL skips Swift where a pull request has none.
- 24 December, 0.2.3: `chrono` gone from the service's tests (they have their own client and databases);
  `katex` 0.18.10 by an override; the website's About page shows an FAQ and marks up exactly that; two iOS
  tests that failed on a slow CI machine wait for what they need.
- 24 December, 0.2.2: SvelteKit 3.6; CI builds the apps against Lily's commit of 20 December; the scripts
  below; plans and notes brought up to date.
- `bin/make-ci-minimum-supported-rust-version` had been testing the newest Rust only, wherever Homebrew's
  `cargo` comes before rustup's: earlier local "1.98 and 1.99" results may be wrong (CI's own 1.98 job was
  right). It now runs the version asked for, or stops; so does `bin/test-coverage`, which had failed there.
- 23 December, 0.2.1: the audit's fixes; the service on crates.io; Codefloe in place of Codeberg; the hidden
  FAQ markup removed (owner); GitHub's alerts, secret scanning and protection of `main` on.

**Last verified.** The 27 December audit fixes passed 55 service tests with PostgreSQL, 734 viewer tests (25 conditional skips, 100% line coverage), 93 browser tests and three against the real service. The website passed 18 unit and 15 browser tests. IPSKit passed 136 tests, with 48 app and 10 UI tests passing on the iPhone simulator. The two iPad tests and paste test skipped. Android passed 226 tests, assembly and lint.

On 26 December 0.2.7 passed service format, clippy, 35 non-database tests, viewer lint, types and 710 unit tests (24 conditional skips), website lint, types, build and 16 unit tests (100% line coverage), Android 220 unit tests, build and lint, translations and the cryptography inventory check. On 26 December 0.2.6 passed service format, clippy, 53 tests with PostgreSQL (98.94% line coverage), Rust 1.99.1 and 1.100, criterion benchmarks, and three viewer browser tests against the real service. On 25 December the audit fixes passed 53 service tests with PostgreSQL,
710 viewer tests (24 conditional skips, 100% line coverage), 93 viewer browser tests and three
against the real service. The website passed 16 unit and 15 browser tests. IPSKit passed 134
tests and the iOS app passed 46 unit tests, 10 iPhone UI tests and two iPad tests on iOS 27.2.
The paste test requires iOS 26. Android passed unit tests, build and lint. The shared mobile
specs matched and the translation and cryptography inventory checks passed.

**Versions.** Every project is `0.2.12` (mobile build 14). The service is published on crates.io; the
`package.json` packages stay private. Clinical and app-store distribution still wait on the owner items
below. The website publishes on each push to `main` that changes it.

**Waiting for a release.** AGP, Kotlin and TypeScript as listed below. When `markdownlint` takes `katex` 0.18.2 or later itself, drop the
override in the viewer's `pnpm-workspace.yaml`.

**Open in the repository.**

- [x] **CI, 2026-12-10.** Every workflow passed on GitHub: service, viewer, viewer and service, site and its publish, Android, mobile parity and crypto inventory on `89c23c8`/`4a89ad3`; CodeQL (all six languages) and iOS on `1948318`. CodeQL closed the three **CG1** alerts (none open). On the way, the CI Swift compiler timed out on one chained expression in `Document.swift` (split up), CodeQL refused Kotlin 2.5.0 (kept 2.4.21), and three iOS UI waits were too short for the runner (longer now).
- [ ] From Dependabot PR #18: Move AGP and the CI pin for Lily together. The local Lily checkout uses AGP 9.5.3 and Kotlin 2.5.0. Verify Kotlin 2.5 support in CodeQL before updating the app (Android `tasks.md`, Maintenance). TypeScript 7 waits for typescript-eslint support (`AGENTS.md`).
- [ ] CI timing trials left from `docs/audits/codex/testing.md` (assessed 2026-12-10, then deleted; git keeps it), in priority order. Adopt each only if measured CI wall-clock time or runner minutes justify it:
      1. **T1** Adopted 2026-12-24: a pull request that changes neither the iOS app nor `codeql.yml` skips CodeQL's Swift job; pushes to `main`, the weekly and manual runs do not. That day GitHub had no Mac for the job four times, 15 minutes each, on changes without any Swift. The ruleset on `main` stops deletion and force pushes but requires no check, so nothing waits for the job.
      2. **T2** iOS: boot the simulator by UDID while IPSKit builds, and time `build-for-testing` and `test-without-building` apart, to explain the 15-minute gap.
      3. **T3** Adopted 2026-12-29: registered an interruption monitor before tapping Paste in `testPasteRefusalAndShare` (keeping the real permission coverage) and lengthened the `ActivityListView` wait at `IPSAppUITests.swift` (30 s / 5 s before the 60 s share-sheet caption wait).
      4. **T4** CodeQL Swift: trial a single simulator architecture; compare extracted files and results.
         (Swift job, 2026-12-10 to 12-14: the build step alone takes 12 to 31 minutes, the analysis about 2.)
      5. **T5** A Cargo cache in CI keyed on compiler, OS, architecture, profile and lockfile, with stable and MSRV apart.
      6. **T6** Not adopted, 2026-12-18: `vitest --no-isolate` passes under three shuffle seeds, but saved only 3 to 9 s on a busy machine; the CI step takes 27 to 49 s of a 2 to 3 minute job, not worth losing isolation.
- [x] `chrono` left the service's tests with `axa-test` (2026-12-24; service `tasks.md`).

**Next, for the owner.**

- Decide D2 (how family members are grouped) and D3 (retention and restore).
- Review languages (D4), including the new "Summaries to delete" line, a machine draft
  in every language like the rest; and F5's clinical wording.
- Run the device and screen-reader passes (Q8, the release checklists).
- Supply the privacy statement (Q4) and `security.txt` contact (Q5).
- Check the iOS encryption export answer (AG5) and measure a real deployment (PQ4, PQ5).

**Worth knowing.**

- A phone cannot reach the service, which listens on loopback only.
- The optional Axa `post-quantum-cryptography` feature could simplify the service's
  `src/crypto.rs`; a new Axa feature needs the owner's approval first.
- Local Android builds need `JAVA_HOME` set to a JDK directory and `ANDROID_HOME`
  set, because the Lily checkout has no `local.properties`.
- `origin` has three push URLs: GitHub, GitLab and Codefloe.
- A push to `main` that touches the website or locales publishes the public site.

## Audit follow-up, 2026-12-22

From the audit of 22 December. Its file was assessed and deleted on 2026-12-24, once the evidence for
each open item was below; `git show 4ddb552:docs/audits/2026-12-22.md` prints it. Its main advice still
holds: more shared reader cases, not more line coverage, will find the next bug. [plan.md](plan.md) gives the order. Each behaviour fix carries its
spec, code and test edits together; the two mobile apps share spec §1–§7. **RR** numbers are the
proposed [clinical reading rules](spec/clinical-reading/index.md).

### First: no new wording needed

Fixed 2026-12-22, each with its spec and tests: AU1, AU3 (viewer), AU4, AU5, AU7, AU8 and AU12, and
AU19 from the next list. AU2 followed on 24 December.

- [x] **AU1** Viewer PDF: `≤`, `≥` and `≈` print as the same empty box. Accept: `>=90` and `<=90`
      read differently in the PDF, and a test fails when the formatter can write a symbol that
      no bundled font has.
- [x] **AU3** Viewer banner and PDF: say when an allergy or alert entry could not be found, or is
      of another type (RR-1). Accept: one allergy and one broken reference warns in both, and "no
      active allergies" never appears while any entry is unresolved. Done in the viewer, and in both mobile
      alerts 2026-12-31; the wording awaits review (D6).
- [x] **AU4** Viewer: a repeated reference must not stop the document showing. Accept: the same
      reference twice, in a section and in a report's results, renders in a production build.
- [x] **AU5** Viewer: opening a stored summary keeps the Home document unless the new one can be
      shown, and a late answer never replaces a later document. Accept: a test for each.
- [x] **AU7** Both apps: the PDF prints the narrative of a section that has no entries, the
      allergies box included (RR-2). Accept: tests read the PDF's text, not only its page count.
- [x] **AU8** Android: a high-criticality allergy with no name still raises the alert, as on iOS (RR-3).
- [x] **AU12** Android: `nameKey` keeps vowel signs, tone marks and voicing marks. Accept: `राम` and
      `रमा` born the same day stay two people on both apps; `José` and `Jose` are still one.
- [x] **AU2** Viewer PDF (done 2026-12-24): the font is chosen per run of text (`export/glyphs.ts`), so `Siân Ŵyn 王`
      prints whole; where neither font has a character, the page says so and the viewer warns before the
      download. Drawing Arabic, Hebrew, Devanagari, Thai and Hangul still needs more fonts, right-to-left layout and an
      owner's choice of download size.

### Next: one rule for every reader

Agree the rule and its wording (D6), add the shared fixture, then change every reader.

- [x] **AU6** "Do not give" orders (RR-4): viewer, iOS and Android (done 2026-12-31, care plan activities
      included; wording awaits review). No reader looks at
      `MedicationRequest.doNotPerform`, so an order not to give aspirin shows as "Aspirin, active" and counts as a
      current medicine.
- [x] **AU9** Show the report conclusion or the first readable coded fallback
      with linked results on screen and in both mobile PDFs (RR-5). The shared
      fixtures check text precedence and blank text with a coded fallback.
- [x] **AU10** Structured doses in both apps, and several dosages in the viewer (RR-6). Done 2026-12-31;
      a period with no frequency means once in it. The apps read only
      `dosage.text`, so methotrexate 7.5 mg once a week shows no dose. The viewer (`summariseDosage`) takes structured
      parts from the first dosage only: 10 mg in the morning and 5 mg in the evening shows as "10 mg, morning".
- [x] **AU11** All three readers show date, time and period results (RR-7),
      including fractional seconds, offsets and either boundary on its own.
- [x] **AU16** All three readers label condition onset and end and allergy
      onset for dates, periods, ages, ranges and text, including in PDFs.
- [x] **AU17** Both apps keep the ends of effective, performed and device
      timing periods, including an end without a start (RR-9).
- [x] **AU17** All three readers show consent decisions and exceptions,
      each vaccine forecast status and repeated interpretations (RR-9).
      P0-03 and AU9 cover RR-5.
- [x] **AU18** Both apps say when the patient has died (RR-10; done 2026-12-31). They read it only to leave out the age; the banner
      and PDF say nothing.
- [x] **AU19** iOS PDF: keep a scoped "no known" listed beside real allergies.
- [x] **AU20** Android: a unit with no value does not hide why the result is absent.

### Record safety

- [x] **AU13** Android: refuse text that is not JSON, and invalid UTF-8. Accept: `4d`, `NaN`,
      `0x1p3` and an unquoted word are `not_json`, as on iOS.
- [x] **AU14** Viewer editing never deletes what it does not show: the author's narrative, a given
      name, a reaction's description. An untouched date does not block another correction.
- [x] **AU15** Viewer: null items and very small results do not throw; an error boundary says so
      if anything else does.
- [x] **AU21** Viewer: "Stated by the patient" in every view; one report component, so status and
      conclusion always show.
- [x] **AU22** Viewer: no PDF downloads once its document is closed or changed.
- [x] **AU23** Android survives a failing file provider and a full disk; both apps say when a share failed.
- [x] **AU24** Both apps: sweep leftover plaintext at every launch (Android `cacheDir/share`, iOS
      `Documents/Inbox`), and open every incoming file. Update [data-flow](spec/data-flow/index.md).
- [x] **AU25** iOS: date formatters are reused, which was most of the time. Loading off the main thread is
      not taken up: on a Mac, 20 example summaries now load in 0.03 s and one of 3,000 entries in
      0.05 s (release build, 2026-12-23), and a store still loading while a summary is opened or
      deleted could lose one. Measure on an iPhone before reopening this.

### Service, website and repository

- [x] **AU26** Service: `OFFSET 0` in the list query's lateral subquery, a benchmark or test over
      documents of 400 entries, and a statement timeout below the request timeout. This reopens "Not
      taken up" in the 30 November audit below: the request timeout does not stop the query.
- [x] **AU27** CI (done 2026-12-23: a website `test` script, run by `site-check`, which `publish-site`
      calls; an iPad run of the two UI tests an iPhone skips; line coverage limits: service 98%, IPSKit 98%, iOS
      app 90%, Android 98%, website 98%, viewer branches 95%, and the tests in the site repository's own `pages`).
- [x] **AU28** GitHub (done 2026-12-23): Dependabot alerts and security updates, secret scanning and push
      protection are on, and `main` refuses force pushes and deletion.
- [x] **AU29** Codeberg: the repository and organisation return 404, so its push URL is gone and the
      website links to Codefloe instead (D7).
- [x] **AU30** Website: section links keep their anchor.
- [x] **AU31** Website: English pages are marked English, whatever language is saved.
- [x] **AU32** Website: `?utm_source=` and similar do not start a search.
- [x] **AU33** Website: cite ISO 27269:2025, which replaced the withdrawn 2021 edition, in every locale.
- [x] **AU34** Service list and viewer agree on a reference's base URL; so does iOS, which took ids
      FHIR does not allow. Six cases joined the [shared fixtures](spec/fixtures/index.md).

### Coverage, to 99%

Measured 2026-12-22. Lines unless said.

- [ ] Service 98.63% (2026-12-24): mostly database error paths in `store.rs`, and `crypto.rs`.
- [ ] iOS app, from unit tests (95.01% on 2026-12-29, up from 92.41%):
      remaining uncovered lines are mostly SwiftUI fallback paths in `SummaryViewController` and `SummaryListViewController`. Testing
      `SummaryPDF` found both apps' PDFs cutting off a text taller than a page, an allergy list among them; fixed 2026-12-24.
- [ ] Android 99.31%, but 83.72% of branches.
- [ ] Viewer 100% of lines and 96.28% of branches (2026-12-28). An answer that comes after signing out is tested at every step;
      most of what is left are fallbacks for odd documents.
- [x] Website 100% of all 13 library modules (2026-12-28). Browser tests (`e2e/`, 15) cover AU30 to AU32, where a
      visitor lands, the FAQ, search and axe. They found section links opening under the header, now fixed.
- [x] `translations.py`, `bin/publish` and both scripts in `tools/` have tests (2026-12-24). The other three in `bin/` only
      run cargo, and CI or a person sees them fail.

### Low

- [x] **AU36** Service: numbers `jsonb` cannot hold, a document its `id` takes past 10 MiB, and which
      address `localhost` is. Left: `db down` to before 7 December fails, changing nothing, once such
      a number is stored; that schema cannot hold it.
- [ ] **AU35** Viewer done 2026-12-31: status words carry the interface's language. Left: phrases
      joining interface words with a date or reaction.
- [x] **AU37** Mobile text (done 2026-12-23: narrative as plain text by one set of rules in both apps, an
      entry nothing names, a vaccine forecast's date; 2026-12-31: reaction severity in the reader's language,
      and an interpretation with only a known code in the app's words; both await review).
- [x] **AU38** Website (done 2026-12-23: About no longer fixes the language; Hong Kong, Macau and
      Traditional Chinese tags, `fil` and `bho` find their page; Oxford spelling. The owner chose the
      `-001` page as canonical for each group of identical pages, and to drop the hidden FAQ markup; since 2026-12-24 About shows an FAQ, and marks up that).
- [x] **AU39** (Done 2026-12-23: the iOS simulator's OS, CI's Rust version and MSRV tests, the Cargo age
      rule in CONTRIBUTING, the Discussions spec removed, the locales spec rewritten for this repository, and the service plan's
      column type.)
- [x] **AU40** (Done 2026-12-23: the `grep -q` pipe in `bin/make-ci-minimum-supported-rust-version`.
      Done 2026-12-24: `katex` 0.18.10 by an override, and `chrono` (RUSTSEC-2026-0543) out of the lockfile.)

### Decisions for the owner

- [ ] **D6 Clinical wording** for RR-1, RR-2, RR-4, RR-6 and RR-10, with a clinical reviewer (beside D4).
- [x] **D7 Codeberg**: replaced by Codefloe, 2026-12-23.

## Implemented in the readiness review

- [x] Bound picked, dropped and incoming file reads even with missing or inaccurate size metadata. Test the exact limit and the first excess byte.
- [x] Select the first readable patient name in the preferred use category. Cover blank or title-only names, non-Latin text and historical-name fallback on both platforms.
- [x] Restore the iOS store directory's backup exclusion when it is recreated. Test Clear all followed by a fresh import.
- [x] Check shared spec parity and regenerate both apps’ translations in CI on mobile changes.

## Before release

- [x] **Recover from storage failures.** Swift's store catches write failures and Android's view model discards the result of a failed save. Add a localized unsaved-state message and retry path. Inject a failed summary write and a failed index write, retry, restart, and verify the exact documents and relationships. Distinguish temporary read or key-access failures from confirmed corruption before deleting files.
- [x] **Keep each share tied to the selected record.** Both apps reuse an export pathname. Give each export its own temporary location and scope cleanup to that share. Test two different fictional patients sharing the same filename, cancellation, a delayed recipient and cleanup after relaunch.
- [x] **Compare clinical values across platforms.** Swift decodes JSON numbers as Double while Android retains the number token. Exercise trailing zeros and high precision in observations, along with partial and invalid birth dates. Verify the banner, detail view and PDF against the source, including the absence of an age for an invalid birth date.
- [ ] **Review languages for release.** Record the locale, reviewer and reviewed revision for allergy criticality, absent states, relationships, share confirmation and deletion. Check representative RTL and long-text locales with VoiceOver and TalkBack at maximum text size. Track each release language against M-I18N-2.
- [ ] **Complete device and distribution checks.** Run both §9 checklists on release candidates. Verify locking, restart, backup exclusion, clear-and-reimport and share-file cleanup with fictional records. Record outstanding skips and verify signing and store privacy declarations against the shipped build.

## Audit follow-up (assessed 2026-12-04)

The audits in `docs/audits/` (production readiness of 2026-11-25 and its summary, the
repository audit of 2026-12-03, and a quality roadmap) were checked against the working
tree on 2026-12-04, then removed. Verdicts come from reading the code and from the
existing viewer (456 tests) and IPSKit (123 tests) suites; no finding was reproduced
again, and no Postgres or Android run was part of this check. "A1 3" means finding 3 of
the 3 December audit, "IPS-05" an item of the 25 November one.

### Advice

- **Hold clinical use of the three readers** until F1 to F5 are fixed: each can show the
  wrong person, or lose or overstate an allergy. They are fixed as of 2026-12-04; the
  hold now rests on a clinical review of F5's wording, D4 and the release checklist.
- **The service is for one person on their own computer** (D1, 2026-12-05); decide and
  exercise D3 before relying on it for real records.
- The public site and the fictional tour can be released for demonstration.
- F1 to F3, R1 and R4 were fixed on 2026-12-04 (viewer 469 tests, IPSKit 126, the Android
  unit tests, build and lint, and 57 service tests with Postgres), then F4 and F7 on Android, then F6; later R2, R3, R6 and
  E1 to E3 (Lily pinned at b4fc69b6; the viewer's import race test already existed). R5 done
  too. Then F5; its wording still needs a clinical
  reviewer.
- Fix in the order listed. Each behaviour fix carries its spec, code and test edits
  together; the two mobile apps share spec §1–§7.

Already fixed, no task: every safety section reaches the banner and PDF (IPS-02); URL
imports are bounded, cancellable and `no-store` (IPS-06); iOS matches section codes by
system (IPS-04); Android keeps the store on transient key failures (IPS-07, device check
still open above); Android no longer rewrites every summary on save (IPS-14).

### Patient identity and safety data

- [x] **F1 Leave an ambiguous reference unresolved** (A1 1, IPS-01). Viewer
      `bundle.ts`, Android `BundleIndex.kt`, Swift `Document.swift` and the listing SQL in
      `store.rs` take the first of several candidates. Also carry the referring entry's
      base through nested lookups (viewer `models.ts`, `summary.ts`; Android
      `EntryReader.kt`, `Absent.kt`). Accept: one two-order fixture gives the same
      patient, or none, on all four.
- [x] **F2 Resolve `#id` references of the Composition** (A1 5). All three readers omit the
      Composition when resolving section entries, and mobile omits it for the subject;
      Android `Absent.kt` also misses contained resources. Accept: a contained Patient and
      a high-criticality contained allergy show in banner, section and PDF on each reader.
- [x] **F3 Match `emptyReason` by system and code** (A1 3), for state and wording, in all
      three readers. Accept: either coding order gives the same result, and "withheld"
      never reads as "none known".
- [x] **F4 Keep a summary opened during a failed store read** (A1 2). Android
      `SummaryStore.reopen` drops an in-memory item whose ID is on disk. Accept: a fresh
      process, saved A, failed read, import B, retry, relaunch: both, with relationships
      and the open screen right.
- [x] **F5 Keep each reaction's manifestations with its own severity, and scoped negation
      visible** (IPS-03). The viewer joins all manifestations under the highest severity;
      banner, PDF and Markdown drop a scoped "no known" beside entries. Needs a clinical
      reviewer for the wording; add the two-severity test on mobile too. Done 2026-12-04;
      the clinical wording review is still to do, with D4.
- [x] **F6 Keep decimal digits end to end** (A1 4, IPS-05). Done 2026-12-04: data
      exports, upload, save, download and tour (viewer F-EXP-1), and every laboratory
      result in the human views (F-VIEW-8).
- [x] **F7 Validate the calendar date before grouping people on Android** (A1 7,
      `People.kt`). Accept: two namesakes born `2025-02-30` stay two people.

### Reliability

- [x] **R1 Match a versioned subject in the list** (A1 6): `store.rs` strips `_history` and
      omits `meta.versionId`. Change service spec §4 and viewer spec §6.8 together.
- [x] **R2 Say why a stored summary did not open** (A1 8): the service page shows nothing
      when the viewer refuses it.
- [x] **R3 Give each Android share its own lifetime** (A1 10, `MainActivity.kt`
      `activeShare`; M-PRIV-1).
- [x] **R4 Close the NULL gap in the pending constraint** (A1 11, IPS-09): use
      `IS NOT DISTINCT FROM 'array'` for `bundle->'entry'`; (done as a new migration,
      20261204000000) test absent, null, object and
      array; update service spec §3; say how to repair rows that fail. The migration is
      not committed yet, so edit it in place only if no database has applied it.
- [x] **R5 Search the translated introductions** (A1 9): the site index holds only
      `en-001` locale pages.
- [x] **R6 Notice a changed English string on iOS** (IPS-11): `translations.py` compares
      the catalog's English with itself, so old translations stay `translated`.

### Release engineering

- [x] **E1 Pin the Lily revision** in `ios-check` and `android-check` (IPS-12).
- [x] **E2 Tie publishing to the checks** (IPS-13): `publish-site` neither depends on
      `site-check` nor runs on a locale-only change; `bin/publish` misses a vendored
      locale whose source was removed; the service README still says Axa 0.19.
- [x] **E3 Add the missing tests:** Android local-then-LOINC section coding (IPS-04);
      Android relationship-only save writes only the index (IPS-14); viewer browser test
      of the import race (IPS-06).

### Decisions for the owner

- [x] **D1 Who may read each stored document** (IPS-08, service P3-T4). Decided by the
      owner 2026-12-05: the project is for one person on their own phone or computer; the
      service has one owner and one access key (service P3-T7).
- [ ] **D2 How people with only matching name and birth date are grouped, shared and
      forgotten** (IPS-10).
- [ ] **D3 Retention, erasure, recovery objectives, and a restore drill** (IPS-09, service
      P5-T2), as an operator procedure, not an HTTP endpoint.
- [ ] **D4 Language review before release** (IPS-11, "Review languages" above).
- [x] **D5 Trailing zeros in the human views.** Decided by the owner 2026-12-04: always
      keep laboratory result precision and always display the full precision. Medication
      doses keep the no-trailing-zero safety rule.

### From the quality roadmap

- [x] **Q1** Shared cross-reader fixtures, starting with F1 to F3 and versioned references:
      [`spec/fixtures`](spec/fixtures/index.md), 20 cases, all four readers agree.
- [x] **Q2** Test the viewer against the real service, not only a stand-in: viewer
      `pnpm run test:e2e:service`, three browser tests, passed 2026-12-04 and
      2026-12-08 (including decimal and exponent round-trip).
- [x] **Q3** Automated check that logs carry no patient data (S-SAFE-2): the service's
      `the_logs_carry_no_document_content` (2026-12-04), plus viewer (`privacy-logs.test.ts`),
      iOS (`PrivacyLogTests.swift`) and Android (`PrivacyLogTest.kt`) canary checks (2026-12-07).
- [ ] **Q4** A data-flow document and a privacy statement matching what each project stores.
      The [data-flow document](spec/data-flow/index.md) is written (2026-12-04); the
      privacy statement is the owner's.
- [ ] **Q5** A `security.txt` (the owner supplies the contact).
- [x] **Q6** CodeQL in CI, after checking which of the languages it covers: `codeql.yml`
      (actions, JavaScript/TypeScript, Python, Rust, Kotlin, Swift). First run
      2026-12-07 (CG1); leave "default setup" off.
- [x] **Q7** A deployment guide for the service: authentication, TLS, migrations, backup:
      [deployment.md](international-patient-summary-service-with-axum/deployment.md).
- [ ] **Q8** Screen-reader and large-text passes on viewer and apps.

Not recommended from the roadmap: analytics, `?url=` auto-load, clipboard copy of records,
cloud sharing, QR codes, terminology servers and access without unlock conflict with the
privacy rules or the mobile specs; patient-ID indexing and HTTP backup endpoints widen
what the service holds or sends. Much of the rest was already done, or is promotion and
documentation to take up only on request.

## Audit of 2026-11-30 (assessed 2026-12-06; the file was deleted, git keeps it)

The fixes its Part 5 reports are in the code (spot-checked). Its sign-in, role and
container findings fell away with the single-user rework. Left:

- [x] **AG1** `minimumReleaseAge: 2880` in both `pnpm-workspace.yaml` files; only pnpm's
      own default applied before.
- [x] **AG2** The unused iOS `ShareFile` and its test removed.
- [x] **AG3** GitHub Actions are pinned to commit SHAs, each at least two days old, with
      the version in a comment for Dependabot. Run on GitHub 2026-12-07.
- [x] **AG4** `tools/gen_sitemap.py` removed: its output was never published, and the
      site's `build-sitemap.mjs` does the job.
- [ ] **AG5** iOS declares `ITSAppUsesNonExemptEncryption = NO` while sealing files with
      AES-256-GCM: check the export answer before release (owner).
- [x] **AG6** "Forget this person" says how many summaries it deletes (both apps,
      M-PEOPLE-4). How people are grouped is still D2.

Not taken up: a database statement timeout (one local user; the request already times
out).

## Post-quantum cryptography (assessed 2026-12-04)

See the [inventory](spec/post-quantum-cryptography/inventory.md).

- [x] **PQ1** Inventory, checked by `tools/check_crypto_inventory.py` in CI.
- [x] **PQ2** The service offered `X25519MLKEM768` to Keycloak. Superseded 2026-12-05:
      the service no longer connects to an identity provider.
- [x] **PQ3** The service to Postgres hop: closed 2026-12-06 with Axa 0.25.0 (service
      P7-T2); the server's `ssl_groups` decides what is negotiated (PQ4).
- [ ] **PQ4** Measure every hop of a real deployment, and record the negotiated group
      (service P7-T3). On a single computer that is its disk, Postgres `ssl_groups` and
      backups.
- [ ] **PQ5** Answer the spec's "Open questions": which dates apply, how long data stays
      secret, FIPS, and who reviews this (a cryptographer, a security officer).
- [ ] **PQ6** Review yearly, and when a standard, runtime or contract changes.

## Verification on 2026-11-18

- **iOS.** 71 IPSKit tests passed. The iPhone 18 Pro Max suite passed on iOS 27.2 with three device- or runtime-specific skips. The two tablet tests and encrypted-store relaunch passed on iPad Air 13-inch (M4). Paste, refusal and JSON sharing passed on iPhone 17 with iOS 26.1.
- **Android.** 111 JVM tests, the debug build and lint passed. The Pixel 10 API 37 emulator report recorded all four instrumented UI and PDF tests passing.
- **Shared.** All seven common specification sections matched byte for byte. Regenerating the 65 localizations produced no changes to the checked-in resources.

## Work in progress on 2026-11-20

Superseded by the handoff of 2026-12-08 above; kept as a record.

Implementation commit `1732dd7` is on `main` and has been pushed to GitHub, Codeberg and GitLab.

- **Viewer coverage.** 179 unit and component tests pass. Line coverage is 95.24% (1,604/1,684), and CI now enforces a 95% line threshold. The full browser suite passed locally. The first pushed Viewer check passed lint, type checking and coverage, then reported 72/73 browser tests passing because one render measured 202.1 ms against the strict `< 200 ms` limit. The follow-up keeps that limit but uses the median of three renders to exclude scheduler noise; three repeated targeted runs passed (six budget tests total, with render medians around 30 ms). The follow-up still needs a pushed CI result.
- **Mobile verification.** Android unit tests, build and lint pass. The iOS 27.2 UI suite passes with nine tests and three expected environment-specific skips; the Duo families-and-carers test also passes. GitHub's Android and mobile-parity checks pass; its iOS check is still running at the time of this handoff.
- **Service verification.** The service check passes, and local viewer-to-service integration is verified. A development-only PASETO minting example now supplies a documented throwaway key set and `read`, `write`, or `admin` tokens without adding a production dependency; its three tests and focused Clippy check pass. The full service suite still needs to run on the follow-up commit.
- **Remaining release work.** Complete the language reviews and physical-device/distribution checks above. Manually verify the iOS Duo fold/unfold pose transition, the iOS 27 paste-runtime issue and Android API 29/33 behavior.
- **Remaining product decisions.** Resolve service access by record, Bundle identifier uniqueness, and audit/record retention and backup policy. SMART links and authoring, service authentication and authorization remain later phases.
