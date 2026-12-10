# Mobile release checklist

These tasks track work that affects both apps. Platform-specific device steps and signing work live in the [iOS checklist](international-patient-summary-app-with-swift/tasks.md) and [Android checklist](international-patient-summary-app-with-kotlin/tasks.md).

## Handoff, 2026-12-08

Start here. All work from the 2026-12-07 / 2026-12-08 audit, CodeQL, Dependabot,
and backlog pass is complete and locally verified in the working tree, and left
uncommitted (per `AGENTS.md`). When staging, include the new untracked files:
`international-patient-summary-service-with-axum/migrations/20261207000000_preserve_ips_bundle_number_tokens.{up,down}.sql`,
`international-patient-summary-ui-with-svelte/src/lib/privacy-logs.test.ts`,
`international-patient-summary-app-with-swift/IPSKit/Tests/IPSKitTests/PrivacyLogTests.swift`,
and `international-patient-summary-app-with-kotlin/app/src/test/kotlin/io/github/internationalpatientsummary/app/PrivacyLogTest.kt`.

**Where things stand.** The project is a personal tool for one user (D1). Since
2026-12-05: accounts, roles and sign-in were removed and the service takes one access
key on loopback; the service moved to Axa 0.25.0, so nothing builds `ring`; GitHub
Actions are pinned to commits; both phone apps say how many summaries "Forget this
person" deletes. On 2026-12-07 / 2026-12-08: all 9 findings in
`docs/audits/codex/2026-12-07.md` (deleted 2026-12-10; git keeps it), CodeQL's three
high alerts (**CG1**), **Q3** no-PHI log/error canary tests across viewer and mobile,
the deterministic CI optimizations from
`docs/audits/codex/testing.md` (deleted 2026-12-10; git keeps it), and subproject `P14-T1`
checklist ticks were completed and verified.

**Last verified.** 2026-12-08 (working tree): service `cargo fmt`, `clippy`, and 49
nextest tests with Postgres; viewer `lint`, `check`, 531 unit tests (13 conditional
shared-fixture cases skipped), 100% line coverage, 79 browser tests, and 3 against the
real service; `IPSKit` 131 tests and iOS app 37 tests; Android 207 unit tests,
`assembleDebug`, and `lintDebug`; website `lint`, `check`, and `build`; crypto
inventory, shared mobile spec §1–§7 `diff -u`, and the 65-language translation check.

**CI, 2026-12-07.** On `main`, every workflow passed on `1589701` (including iOS,
CodeQL, and site publish) except Android check (one flow test raced its own background
save, fixed on `be439fc`).

**Completed in the working tree (2026-12-07 / 2026-12-08).**

- [x] **Audit of 2026-12-07** (`docs/audits/codex/2026-12-07.md` (deleted 2026-12-10; git keeps it)) — all 9 findings fixed across spec, code, shared fixtures, and tests:
      1. *Exponent display (`F-VIEW-8`, `F-EXP-1`)*: viewer `decimals.ts` and `parse.ts` record `/[eE]/` tokens so values like `1e-21` and `1e+21` keep their written spelling in views, JSON/YAML/Markdown, and PDF.
      2. *HL7 status `CodeSystem` selection (`F-VIEW-7`, `M-DOC-5`)*: viewer (`format.ts`, `models.ts`, `absent.ts`, `EntryList.svelte`), iOS (`Format.swift`, `Document.swift`), and Android (`Format.kt`, `Absent.kt`, `Summary.kt`, `EntryReader.kt`) match the standard HL7 system URL first, then a bare coding without `system`, ignoring local codings.
      3. *YAML leading-zero decimals*: viewer `parse.ts` (`normalizeYamlNumber`) normalizes YAML tokens like `04.00` -> `4.00` and `.50` -> `0.50` into valid JSON number tokens while preserving trailing zeroes.
      4. *Contained `#id` & subject ambiguity (`S-API-7`, `M-DOC-4`, viewer §6.2)*: duplicate `#id` contained resources are left unresolved across viewer (`bundle.ts`), iOS (`Document.swift`), and Android (`BundleIndex.kt`, plus `SummaryReader.kt` passing `composition` to `authorName`); service `list_select!` (`store.rs`) ranks all candidates at the winning tier before checking `resourceType = 'Patient'`; added 6 cases to [`spec/fixtures/readers.json`](spec/fixtures/readers.json) (20 cases total).
      5. *Service number token persistence (`S-API-3`)*: reversible migration `20261207000000_preserve_ips_bundle_number_tokens` converts `ips_documents.bundle` to PostgreSQL `json` alongside a `listing` `jsonb` projection; `store::insert` and `store::find` bind `$2::json` / read `bundle::text` via `serde_json` (`arbitrary_precision`) so exponents (`1.20e+3`, `1e-21`, `1e+21`) round-trip without `jsonb` expansion (`http-service.ts` `create()` also captures `rawJson`).
      6. *Nested `Observation.hasMember` panels (`F-VIEW-4`)*: `ObservationValue.svelte` renders nested member panels recursively with `.observation-components` indentation in `static/assets/style.css`.
      7. *Mobile `Clear all` failure recovery (`M-STORE-4`, `M-STORE-5`)*: Android (`EncryptedStore.kt`, `AppViewModel.kt`) and iOS (`KeychainKeys.swift`, `EncryptedStore.swift`, `SummaryStore.swift`) surface file or key erasure failures and re-attempt full erasure on retry or before a subsequent save.
      8. *Viewer service session & save confirmation (`F-SIGN-3`, `F-SIGN-6`)*: `remote.svelte.ts` separates internal `#clearSession()` from explicit `signOut()` so failed sign-ins and `401` responses leave the Home document intact, and `SaveToService.svelte` keeps the `201` save confirmation visible if the follow-up `list()` returns `401`.
      9. *Viewer tour reset isolation (§6.9)*: `tour.svelte.ts` clears `viewer` on `reset()` only when `viewer.source?.kind === 'tour'`.
- [x] **CG1** CodeQL's three "high" alerts fixed in code:
      `SummaryListViewController.swift` (`removeInboxCopyIfOwned` enumerates `Documents/Inbox` and deletes only the matching owned entry); `narrative.ts` (linear `stripTagsWithoutDom` scanner and single-pass `decodeEntity`); `locales.test.ts` (static `WELSH_FORMS` regex patterns).
- [x] **Dependabot PRs #16 to #19 reviewed**:
      Cargo `rustls` `0.23.46 -> 0.23.48` is a clean patch (`aws-lc-rs` unchanged).
      Viewer and website npm PRs bump `@lilydesignsystem/themes` `0.9.0 -> 0.10.0` without re-vendoring `static/assets/themes/` (`pnpm run sync:lily` required before merge, or `site-check` fails).
      Android Gradle PR bumps `agp` `9.5.1 -> 9.5.3` and `kotlin` `2.4.21 -> 2.5.0`; check AGP 9.5.3 built-in Kotlin and `lily-design-system-kotlin` compatibility (and update the `1.9.0` comment on `kotlinxCoroutines = "1.11.0"`) before merging.
- [x] **Q3 & checklist housekeeping**: added automated no-PHI console/log/error canary tests in viewer (`privacy-logs.test.ts`), iOS (`PrivacyLogTests.swift`), and Android (`PrivacyLogTest.kt`); ticked completed `P14-T1` items in [iOS `tasks.md`](international-patient-summary-app-with-swift/tasks.md) and [Android `tasks.md`](international-patient-summary-app-with-kotlin/tasks.md).
- [x] **CI / test speedups** (`docs/audits/codex/testing.md` (deleted 2026-12-10; git keeps it)): applied deterministic changes — single `site-check` gate on `push` plus `bin/publish`/`publish-site.yml` on PRs, `--bin` prebuild in `viewer-service-check.yml`, `--only-shell chromium` in viewer workflows, and deduplicated 5 `en-US` light-theme axe scans in `e2e/a11y.spec.ts`.

**Open in the repository.**

- [ ] Commit and push the working-tree changes when ready, then confirm on GitHub CI that CodeQL closes the three **CG1** alerts and all updated workflows (`viewer-check`, `viewer-service-check`, `site-check`, `mobile-parity`) pass.
- [ ] Act on Dependabot PRs #16 to #19 per the review notes above.
- [ ] CI timing trials left from `docs/audits/codex/testing.md` (assessed 2026-12-10, then deleted; git keeps it), in priority order. Adopt each only if measured CI wall-clock time or runner minutes justify it:
      1. **T1** Gate CodeQL's Swift job (macOS, about 24 minutes) inside the workflow for prose-only diffs, with an explicit allowlist; keep the required status and the scheduled and manual full runs; trial on a PR against branch protection first.
      2. **T2** iOS: boot the simulator by UDID while IPSKit builds, and time `build-for-testing` and `test-without-building` apart, to explain the 15-minute gap.
      3. **T3** iOS: register an interruption handler before tapping Paste in `testPasteRefusalAndShare` (about 2 minutes of idle waits), keeping the real permission coverage.
      4. **T4** CodeQL Swift: trial a single simulator architecture; compare extracted files and results.
      5. **T5** A Cargo cache in CI keyed on compiler, OS, architecture, profile and lockfile, with stable and MSRV apart.
      6. **T6** Viewer: trial `vitest --no-isolate` (local coverage 18 s down to 7 s) under several shuffle seeds before adopting.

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
- `origin` has four push URLs (GitHub, GitLab, Codeberg, Codefloe); `AGENTS.md`
  names three.
- A push to `main` that touches the website or locales publishes the public site.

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
