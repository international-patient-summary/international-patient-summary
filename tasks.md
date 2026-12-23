# Mobile release checklist

These tasks track work that affects both apps. Platform-specific device steps and signing work live in the [iOS checklist](international-patient-summary-app-with-swift/tasks.md) and [Android checklist](international-patient-summary-app-with-kotlin/tasks.md).

## Handoff, 2026-12-20

Start here. **Newest work: [the audit of 22 December](#audit-follow-up-2026-12-22)**, AU1 to AU40;
what is left there waits on wording, fonts or others' releases. On 23 December: release 0.2.1 of every
project, the service on crates.io, dependencies updated (Axa 0.28 and `axa-test` 0.19 wait for the two-day
age), Codefloe in place of Codeberg on the website, and the viewer's Home page title. On 20 December: the website's search index
was split per locale (compact 1.8 KB `search-index.json` manifest + 127
`search-index/<locale>.json` files, 69 canonical, down from a single 2.05 MB file) with
preferred-locale loading and canonical cross-language fallback, and Schema.org JSON-LD
entity/FAQ markup was added (`src/lib/schema.js`, `JsonLd.svelte`, `scripts/test-site.mjs`;
English `FAQPage` emitted on English pages only). In the service, `Cargo.lock` refreshed
within the two-day publish age (`aws-lc-rs` 1.20.0, `aws-lc-sys` 0.48.0, `axum-test`
21.1.0, `serde` 1.0.230, `tracing-subscriber` 0.3.24, `rand` 0.10.5), and `Cargo.toml`,
`README.md`, `spec/index.md`, `llms.txt`, `llms.json`, and
`spec/post-quantum-cryptography/inventory.md` were aligned with Axa 0.27, `axa-test` 0.18,
`benches/ips.rs`, and the folded `tests/main/` suite. In the viewer, `@playwright/test`
moved to 1.66.1 and the stale `dompurify@3.4.18` release-age exemption was removed.
All seven `LICENSE.md` files were harmonized to the exact 7-license list and SPDX
expression in `spec/licenses/index.md` (removing stray Lily boilerplate from four
subproject files); specs, plans, `llms.txt`/`llms.json`, root `AGENTS.md`, and both
`skills/*/SKILL.md` files were updated; stale root `target/` and empty `.claude/` were
removed; the three unread Dependabot notification threads (#16, #18, #36) were cleared
on GitHub; and the `0.1.0 — unreleased` version bump hold was removed, bumping all five
projects to `0.2.0` (mobile build numbers `1` → `2`).

Earlier, on 18 December: dependency updates in every project but iOS, Lily
`svelte-headless` 0.23.0 with the fixes it needed, the record editor editing patient
details in the viewer (P10-T1), matched Dependabot groups, and the Android spec's store
recovery text. It covers Dependabot PRs #20 to #29 and, but for Kotlin, AGP and
coroutines-test, #30. On 19 December: Dependabot PRs #24, #26 and #31 to #35 (Axa 0.27,
Svelte 5.61, Vite 8.4.4, tracing, CI actions); #36 is held back; the viewer edits
allergies, problems and medication statements (P10-T2), not yet reviewed by a clinician
(P10-T4, owner).

**Where things stand.** The project is a personal tool for one user (D1). On 2026-12-10:
the 7 December audit fixes, CodeQL's three high alerts (**CG1**), the no-PHI log canaries
(**Q3**) and the CI speedups were committed (`9745da7`); both audit files in
`docs/audits/codex/` were assessed and removed (git keeps them; their leftover CI trials
are T1 to T6 below); the service moved to **Postgres 19** (`deployment.md` says how to carry
a Postgres 18 volume across); dependencies were updated in every project; and the root
`Makefile` gained `ci-minimum-supported-rust-version`, `test-benchmarks` (criterion) and
`test-coverage` (cargo-llvm-cov). Licences were already `CC-BY-SA-4.0`, not
`CC-BY-NC-SA-4.0`; private vulnerability reporting is on.

**Last verified.** 2026-12-20, local, with Postgres 19: service `fmt`, `clippy`, 49 nextest
tests, 98.58% line coverage (902/915), criterion benchmarks (`parse` 322 us, `check`
150 ns, NUL scan 21.1 us), and Rust 1.98, 1.99 (`make ci-minimum-supported-rust-version`)
and 1.100.1; viewer `lint`, `check`, 599 unit tests (13 skipped), 90 browser tests
(171.6 KB gzipped initial JS) and 3 against the real service; website `lint`, `check`,
`build` and 7 site tests; IPSKit 131 tests and the iOS app suite on `iPhone 18 Pro Max`
(13 UI tests: 10 passed, 3 expected device/runtime skips); Android unit tests,
`assembleDebug` and `lintDebug`; mobile spec §1–§7 parity, 65 translation catalogs,
`AGENTS.md` sizes (all < 8 KB), and the crypto inventory.
Before that, 2026-12-18, local, with Postgres 19: service `fmt`, `clippy`, 49 nextest tests,
and Rust 1.98 and 1.99; viewer `lint`, `check`, unit tests, 79 browser tests and 3 against the real
service; website `lint`, `check`, `build`; IPSKit tests; Android unit tests, `assembleDebug`,
`lintDebug`; the crypto inventory. The iOS app suite was not run (nothing there changed), nor any CI.
Before that, 2026-12-10, local, with Postgres 19.0: service `fmt`, `clippy`, 49
nextest tests and 98.58% line coverage, and Rust 1.98, 1.99 and 1.100.1; viewer `lint`,
`check`, unit tests and 79 browser tests; website `lint`, `check`, `build`; IPSKit 131
tests and the iOS app suite; Android unit tests, `assembleDebug`, `lintDebug`; the crypto
inventory.

**Versions.** Every project is `0.2.1` (bumped 2026-12-23). The service is published on
crates.io; the `package.json` packages stay private. Clinical and app-store distribution still wait on the
owner items below. The website publishes on each push to `main` that changes it.

**Open in the repository.**

- [x] **CI, 2026-12-10.** Every workflow passed on GitHub: service, viewer, viewer and service, site and its publish, Android, mobile parity and crypto inventory on `89c23c8`/`4a89ad3`; CodeQL (all six languages) and iOS on `1948318`. CodeQL closed the three **CG1** alerts (none open). On the way, the CI Swift compiler timed out on one chained expression in `Document.swift` (split up), CodeQL refused Kotlin 2.5.0 (kept 2.4.21), and three iOS UI waits were too short for the runner (longer now).
- [ ] From Dependabot PR #18: AGP 9.5.3 waits for `lily-design-system-kotlin`, and Kotlin 2.5 for CodeQL, which supports only Kotlin below 2.4.30 (Android `tasks.md`, Maintenance). TypeScript 7 waits for svelte-check support (`AGENTS.md`).
- [ ] CI timing trials left from `docs/audits/codex/testing.md` (assessed 2026-12-10, then deleted; git keeps it), in priority order. Adopt each only if measured CI wall-clock time or runner minutes justify it:
      1. **T1** Gate CodeQL's Swift job (macOS, about 24 minutes) inside the workflow for prose-only diffs, with an explicit allowlist; keep the required status and the scheduled and manual full runs; trial on a PR against branch protection first.
      2. **T2** iOS: boot the simulator by UDID while IPSKit builds, and time `build-for-testing` and `test-without-building` apart, to explain the 15-minute gap.
      3. **T3** iOS: register an interruption handler before tapping Paste in `testPasteRefusalAndShare` (about 2 minutes of idle waits), keeping the real permission coverage.
      4. **T4** CodeQL Swift: trial a single simulator architecture; compare extracted files and results.
         (Swift job, 2026-12-10 to 12-14: the build step alone takes 12 to 31 minutes, the analysis about 2.)
      5. **T5** A Cargo cache in CI keyed on compiler, OS, architecture, profile and lockfile, with stable and MSRV apart.
      6. **T6** Not adopted, 2026-12-18: `vitest --no-isolate` passes under three shuffle seeds, but saved only 3 to 9 s on a busy machine; the CI step takes 27 to 49 s of a 2 to 3 minute job, not worth losing isolation.
- [ ] `chrono` reaches the service's tests only through `axa-test`; moving to `jiff` needs that change upstream (service `tasks.md`).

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

From the [audit of 22 December](docs/audits/2026-12-22.md), which gives the evidence and the
place in the code for each. [plan.md](plan.md) gives the order. Each behaviour fix carries its
spec, code and test edits together; the two mobile apps share spec §1–§7. **RR** numbers are the
proposed [clinical reading rules](spec/clinical-reading/index.md).

### First: no new wording needed

Fixed 2026-12-22, each with its spec and tests: AU1, AU3 (viewer), AU4, AU5, AU7, AU8 and AU12, and
AU19 from the next list. AU2 is left: it needs a choice of fonts.

- [x] **AU1** Viewer PDF: `≤`, `≥` and `≈` print as the same empty box. Accept: `>=90` and `<=90`
      read differently in the PDF, and a test fails when the formatter can write a symbol that
      no bundled font has.
- [x] **AU3** Viewer banner and PDF: say when an allergy or alert entry could not be found, or is
      of another type (RR-1). Accept: one allergy and one broken reference warns in both, and "no
      active allergies" never appears while any entry is unresolved. Done in the viewer. The mobile alerts have the
      same gap (their PDFs do not); it waits on RR-1's wording (D6).
- [x] **AU4** Viewer: a repeated reference must not stop the document showing. Accept: the same
      reference twice, in a section and in a report's results, renders in a production build.
- [x] **AU5** Viewer: opening a stored summary keeps the Home document unless the new one can be
      shown, and a late answer never replaces a later document. Accept: a test for each.
- [x] **AU7** Both apps: the PDF prints the narrative of a section that has no entries, the
      allergies box included (RR-2). Accept: tests read the PDF's text, not only its page count.
- [x] **AU8** Android: a high-criticality allergy with no name still raises the alert, as on iOS (RR-3).
- [x] **AU12** Android: `nameKey` keeps vowel signs, tone marks and voicing marks. Accept: `राम` and
      `रमा` born the same day stay two people on both apps; `José` and `Jose` are still one.
- [ ] **AU2** Viewer PDF: a script with no glyphs is drawn, or the person is warned before the
      download. Accept: Arabic, Hebrew, Devanagari, Thai and Hangul names, and `Siân Ŵyn 王`.

### Next: one rule for every reader

Agree the rule and its wording (D6), add the shared fixture, then change every reader.

- [ ] **AU6** "Do not give" orders (RR-4): viewer, iOS and Android.
- [ ] **AU9** Report results, conclusions and panel members in both apps (RR-5).
- [ ] **AU10** Structured doses in both apps, and several dosages in the viewer (RR-6).
- [ ] **AU11** Date, time and period results in both apps (RR-7).
- [ ] **AU16** Onset and end given as an age or a range (RR-8), in all three. Android shows no end date at all.
- [ ] **AU17** The detail both apps drop: components beside a value, ends of periods, consent
      provisions, forecast status, every interpretation (RR-5, RR-9).
- [ ] **AU18** Both apps say when the patient has died (RR-10).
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
- [ ] **AU27** CI: (done 2026-12-23: a website `test` script, run by `site-check`, which `publish-site`
      calls; an iPad run of the two UI tests an iPhone skips; line coverage limits: service 98%, IPSKit 98%, iOS
      app 90%, Android 98%, website 98%, and viewer branches 95%). Left: the site repository's own `pages`.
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

- [ ] Service 98.79%: `store.rs` 106, 118, 123, 126, 132, 157; `crypto.rs` 28–30.
- [ ] iOS app 92.41% from unit tests: `SummaryListViewController`, `SummaryViewController`, `SummaryPDF`.
- [ ] Android 99.31%, but 83.72% of branches.
- [ ] Viewer 100%, but 95.12% of branches: `remote.svelte.ts` and `EntryList.svelte` first.
- [ ] Website 93.50% of four modules: bring in the rest, and a browser test for AU30 to AU32.
- [ ] `translations.py` about 26%; `tools/` and `bin/` have no tests.

### Low

- [x] **AU36** Service: numbers `jsonb` cannot hold, a document its `id` takes past 10 MiB, and which
      address `localhost` is. Left: `db down` to before 7 December fails, changing nothing, once such
      a number is stored; that schema cannot hold it.
- [ ] **AU35** Viewer (done 2026-12-23: all but these). Status words inside a Lily record list item still
      carry the document's language, as Lily takes them as strings; a second interpretation or reference range is lost, which waits on RR-9.
- [ ] **AU37** Mobile text (done 2026-12-23: narrative as plain text by one set of rules in both apps, an
      entry nothing names, a vaccine forecast's date). Left for the clinical reviewer: reaction severity
      stays in English, and an interpretation with only a code shows as `system|code` (M-VIEW-7).
- [x] **AU38** Website (done 2026-12-23: About no longer fixes the language; Hong Kong, Macau and
      Traditional Chinese tags, `fil` and `bho` find their page; Oxford spelling. The owner chose the
      `-001` page as canonical for each group of identical pages, and to drop the hidden FAQ markup).
- [x] **AU39** (Done 2026-12-23: the iOS simulator's OS, CI's Rust version and MSRV tests, the Cargo age
      rule in CONTRIBUTING, the Discussions spec removed, the locales spec rewritten for this repository, and the service plan's
      column type.)
- [ ] **AU40** Take `katex` 0.18.2 when `markdownlint` allows it; (done 2026-12-23: the `grep -q` pipe in
      `bin/make-ci-minimum-supported-rust-version`). `chrono` (RUSTSEC-2026-0543) waits on `axa-test`.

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
