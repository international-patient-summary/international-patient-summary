# Tasks

The checklist for [plans.md](plans.md). `[x]` done, `[ ]` open.

## Reader checks, 29 December 2026

- [x] M-VIEW-1/4, M-PDF-1 (viewer P10-T6). Show "Stated by the patient"
  for section entries labelled `PATAST` in mobile alerts, rows and PDFs.

- [x] M-VIEW-1/4 (RR-3). Check both high-criticality alerts when one lacks a name.

- [x] M-READ-1. Check version precedence, ties, and numeric or padded
      target fields in the shared reference cases.

- [x] M-VIEW-6. Check both RR-2 narratives against the shared plain text.

- [x] M-VIEW-1/2/4. Check author and identifier precedence, empty inline
  medicines and a competing reference with an absence code.
- [x] M-PEOPLE-1. Test sharp s, final sigma and distinct identifier pairs
  containing separators. Keep the full date requirement.

- [x] M-CHECK-1, M-STORE-3. Run the shared Unicode and nesting cases and
  test startup and retry with previously accepted summaries.
- [x] M-VIEW-6. Preserve text after 10,000 groups of unclosed markers and
  skip later complete blocks of other kinds.

## Second audit review, 28 December 2026

- [x] M-READ-1 and M-VIEW-4/5. Resolve contained siblings within their entry,
  stop cycles and reject suffix-only patient matches. Compare Flag and CarePlan cases.
- [x] P1-T13. Wait for input focus, scroll to the example headings on a phone
  and check that closing the share sheet removes the temporary PDF and its
  directory. Wait for the app to regain focus before navigating back.
  Verified on a disposable Pixel 7 API 37 emulator on 28 December 2026.
  The smoke test and three PDF tests ran with no skips or failures.
- [x] M-VIEW-4 (AU17). Pair forecasts and vaccines, distinguish consent
      decisions and retain every interpretation in panels and PDFs.
- [x] M-VIEW-4 (AU17, periods). Keep period ends even without a start.
- [x] M-VIEW-4 (AU16). Label condition onset and end and allergy onset
      on screen and in the PDF for dates, periods, ages, ranges and text.
- [x] M-VIEW-4 (AU11). Show time, date and period values at full precision.
  Show one missing-entry notice beside the remaining results in the row on
  screen and in the PDF, even when several member links fail.
- [x] M-VIEW-4 (AU9). Show report conclusions beside measurements on screen
  and in the PDF. Fall back to the first readable conclusion code.
- [x] M-VIEW-1. Check both month-end age cases against Lily.
- [x] M-CHECK-1. Reject raw controls in quoted JSON keys and values.
- [ ] M-I18N-2. Replace the two known label collisions after clinical review.
  The catalog check reports them and fails on new collisions.

## Release readiness

See the [shared release checklist](../tasks.md) for cross-platform work.

- [x] M-STORE-4/5. Report failed file deletion after writing the index and retry cleanup.
- [x] M-CHECK-1. Use Unicode White_Space for the shared subject boundary cases.
- [x] M-VIEW-4. Keep direct, inline and linked observations together with exact numeric tokens.
- [x] M-PDF-2. Preserve current medicines and their dose in any section during fitting.
- [x] M-STORE-4/5. Invalidate pending retry reads on Clear all.
- [x] M-LOAD-1. Apply the import limit while streaming and preserve the bytes at the limit.
- [x] M-VIEW-1. Skip unreadable names and use the preferred readable name in the banner.

## Phase 1 — Viewer

- [x] P1-T1 Gradle 9.9.1 wrapper, Kotlin DSL, version catalog; AGP 9.5.1 with built-in Kotlin 2.4.21; every version checked against the two-day age rule
- [x] P1-T2 Core `ips` package with no Android imports: JSON access, check (M-CHECK-1/2), references (M-READ-1), registry (M-READ-3), absent states (M-VIEW-5), formatting (M-VIEW-7), narrative as text (M-VIEW-6)
- [x] P1-T3 `SummaryReader`: subject (M-READ-2), sections in order plus missing required ones (M-VIEW-3), entries (M-VIEW-4), the allergy alert (M-VIEW-1)
- [x] P1-T4 JVM unit tests: every refusal code and pointer, the five fixtures, crafted cases (43 tests)
- [x] P1-T5 Compose screens: Summaries (M-LIST-1..3), Summary (M-VIEW-1..7), About (M-ABOUT-1); state-driven navigation and Back
- [x] P1-T6 Import (M-LOAD-1), Paste (M-LOAD-2), examples from assets (M-LOAD-3)
- [x] P1-T7 Share via FileProvider (M-SHARE-1); share files removed on return and launch
- [x] P1-T8 Privacy: no network permission, no backup, in-memory store, recents cover (M-PRIV-1..4); `ManifestTest`
- [x] P1-T9 Accessibility: headings, merged rows, TalkBack Delete action, 48 dp targets, font scale (M-A11Y-1/2)
- [x] P1-T10 Lint with warnings as errors, clean
- [x] P1-T11 CI workflow (the repository's `.github/workflows/android-check.yml`)
- [x] P1-T12 README, AGENTS, spec (one file per section, §1–§7 shared with iOS), llms.txt/llms.json
- [x] P1-T13 Compose instrumented smoke test (load examples, open one, banner shows the name): `SmokeTest` in `app/src/androidTest/`
  - Verify: `./gradlew :app:connectedDebugAndroidTest` passes on the `Pixel_10_API_37` emulator (2026-11-17): from an
    empty store, Load examples shows three people and five summaries; Martha's newest opens with her name in the
    banner and the penicillin alert; About, Clear all leaves the empty state.
- [ ] P1-T14 Run the manual checks of spec §9 on an API 29 and an API 33+ emulator before the first release
  - Done on an API 33 emulator (2026-11-16): launch, Load examples, open,
    alert first, Share (chooser names `international-patient-summary.json`;
    file deleted when it closes), Import file from Downloads, an 11 MB file
    refused as `too_large`, delete from the list, About → Clear all, font
    scale 2.0 in dark mode. Fixed from it: P1-T15, P1-T16.
  - Still to do: Paste (API 33 has no `adb` clipboard command), TalkBack, API 29.
- [x] P1-T15 The app switcher showed the record on API 33: cover on focus loss too (spec §8.3)
- [x] P1-T16 Each list row's delete button names its summary ("Delete James Judge") for TalkBack

## Phase 2 — Translations

- [x] P2-T1 Every `locales/` language as `values-*/strings.xml` (65 folders, machine-translated), generated by `../international-patient-summary-app-translations/translations.py`
- [x] P2-T2 Per-app language: `generateLocaleConfig` and `res/resources.properties`
- [x] P2-T3 A unit test that every locale has every key and matching placeholders (`TranslationsTest`)
      Seen on an API 35 emulator (2026-11-16): ar (right to left), de, ja.
- [ ] P2-T4 Clinical review of each translation, by a clinician who reads the language
- [x] P2-T5 Status codes in words, as iOS does (`code_*`, `ui.CODE_WORDS`); dates in the language's digits, like the age
      Seen on an API 35 emulator (2026-11-16): ar shows "الحالة: نشط، مؤكَّد" and Arabic-Indic dates.

## Phase 3 — Open from other apps

- [x] P3-T1 Intent filters for `ACTION_VIEW`/`ACTION_SEND` with JSON types (M-LOAD-4)
      `application/json` and `application/fhir+json` only, category DEFAULT; not `text/plain`, `application/octet-stream` or `*/*`,
      so the app is not offered for every shared link or file (a shared `EXTRA_TEXT` with a JSON type is still read).
      `launchMode="singleTask"`: one activity and one store; `onNewIntent` while running; not again on recreation or from Recents.
      The app's own Share leaves the app out of its chooser.
      Verify: `ManifestTest.theAppOpensJsonFilesFromOtherAppsOnly`, `oneActivityHoldsTheStore`; `IncomingTest`
- [x] P3-T2 The same size check and refusal alert for an incoming document (M-CHECK-2, M-LIST-3)
      `DocumentFiles.read`, shared with Import file and drops; opened through `AppViewModel.open` after the store loads.
      Verify: `DocumentFilesTest`; spec §9 manual step 13 (API 37 emulator, 2026-11-17)

## Phase 4 — PDF

- [x] P4-T1 Port the web viewer's one-page fitting rules to the core, with tests
      `ips/OnePage.kt`: blocks, `SectionKey.pdfPriority`, current medications as must-show, most recent first,
      `plans()` in the web viewer's order, `fit` with a page counter; `Paper` (Letter for en-US), `PdfFile.name`, `PdfInfo.withTitle`.
      Verify: `ips.OnePageTest` (14 tests, a fake page counter for the fitting and the continued case)
- [x] P4-T2 Draw with `PdfDocument`; share as `application/pdf`
      `OnePagePdf.kt` (StaticLayout, system fonts, right to left by the language, isolates for the document's text);
      the Share menu offers "Share the file (FHIR JSON)" or "Share as PDF", both after M-SHARE-2's question;
      made off the main thread, written to `cacheDir/share/` and deleted with it. 13 new strings in `values/` only;
      the 65 languages wait for `translations.py` (`TranslationsTest` and lint's `MissingTranslation` fail until then).
      Verify: `OnePagePdfTest` and `SmokeTest` (`connectedDebugAndroidTest`, Pixel_10_API_37, 2026-11-17): all five
      examples fit on one page at 10 pt in en-US (Letter), en-GB and ar (A4), Title metadata the file name (`pdfinfo`);
      a crafted 150-problem summary is capped to one page at 8 pt; 150 current medicines run to 3 pages marked CONTINUED.

## Phase 5 — SMART Health Links

- [ ] P5-T1 Spec change to M-PRIV-1 (in both mobile specs); network review
- [ ] P5-T2 Parse `shlink:/` links and decrypt JWE in the core, with tests
- [ ] P5-T3 QR scanning, on-device only; passcode prompt

## Phase 6 — Keep summaries

- [x] P6-T1 Spec change to M-PRIV-1 and the root persistence rule (done in Phase 11)
- [x] P6-T2 Keystore-backed encrypted store; always on, not opt-in (Phase 11)

## Phase 7 — Write your own summary

- [ ] P7-T1 Offline terminology source and clinical-safety review
- [ ] P7-T2 Editors for the MyIPS sections; output passes M-CHECK-1

## Phase 8 — The service

- [ ] P8-T1 Open from and save to the service (its spec §4): not possible as things stand (2026-12-05): the service listens only on its own computer (its spec S-SAFE-1), so a phone cannot reach it. Needs a decision on a safe way across, and a network spec change (M-PRIV-1, with P5-T1)

## Phase 9 — Tablets

- [x] P9-T1 The list beside the open summary in a wide window (M-TAB-1)
      Seen on an API 35 emulator in landscape (915 dp), 2026-11-16.
- [x] P9-T2 Keyboard shortcuts for open, paste, examples and delete (M-TAB-2, `Shortcuts`, `ShortcutsTest`)
      Seen on the API 35 emulator (`adb shell input keycombination`): Ctrl+E loads, Ctrl+Backspace deletes the open summary.
- [x] P9-T3 Drop a JSON file onto the list to open it, through the same check (M-TAB-3, `Drops`, `DropsTest`)
      The drop itself: by hand, dragging a `.json` from Files in split screen or a desktop window.
- [x] P9-T4 Screenshots on a tablet in both orientations, in a right-to-left language
      Seen on a Pixel Tablet API 35 emulator in ar (2026-11-16): landscape (1280 dp) two panes, the list
      on the right; portrait (800 dp) one screen, as M-TAB-1's 840 dp says. The document's own section
      title now shows beneath the app's name (M-VIEW-3).

## Phase 10 — Families and carers

- [x] P10-T1 Same person by identifier, or by name and birth date, transitively (M-PEOPLE-1, `ips.People`, `ips.PeopleTest`)
- [x] P10-T2 The list grouped by person, with a heading for each (M-PEOPLE-2, `SummaryStore.people`, `SummaryStoreTest`)
- [x] P10-T3 A relationship per person, in the heading and the banner; only one Me; memory only (M-PEOPLE-3, M-PRIV-1, M-PRIV-3, `SummaryStoreTest`)
- [x] P10-T4 Forget this person, after confirming (M-PEOPLE-4, `SummaryStoreTest.forgetAPersonForgetsTheirSummariesAndRelationshipOnly`)
- [x] P10-T5 Share asks first when more than one person is open (M-SHARE-2)
- [x] P10-T6 Folding keeps the summaries, relationships and the open summary (M-TAB-4, `AppViewModelTest`)
- [x] P10-T7 Translations of the 21 new strings in every `values-*/` (generated from `../international-patient-summary-app-translations/`)

## Phase 11 — Encrypted on-device store

- [x] P11-T1 `EncryptedStore`: each summary and the index in its own AES-256-GCM file, fresh nonce, file role as AAD, atomic writes, in `noBackupFilesDir/store/` (M-STORE-1, M-STORE-2, `EncryptedStoreTest`)
- [x] P11-T2 `KeystoreKeys`: AES-256 GCM key in the Android Keystore, randomized encryption required, not exportable (M-STORE-2)
- [x] P11-T3 Load at launch off the main thread; each summary checked again; a bad summary deleted; a missing key or bad index deletes the store (M-STORE-3, `EncryptedStoreTest`)
- [x] P11-T4 Save every change in order on one thread; Delete, Forget this person and Clear all delete the files; Clear all deletes the key (M-STORE-4, `EncryptedStoreTest.deleteForgetAndClearRemoveFiles`)
- [x] P11-T5 Ids kept across launches (`SummaryStore.index`, `restore`)
- [x] P11-T6 Backup and device transfer stay off (`ManifestTest.theBackupRulesExcludeEveryDomain`)
- [x] P11-T7 Docs: spec §8, §9, AGENTS.md, README, plans, llms
- [x] P11-T8 Translations of the changed strings (`empty_body`, `about_privacy_body`, `clear_all_body`, `people_forget_body`) in every `values-*/`
- [x] P11-T9 Failed summary/index saves keep the summaries open, show a localized retry, and restore exact bytes and relationships after retry; temporary key/file access failures preserve the store (M-STORE-5, `EncryptedStoreTest`, `SummaryStoreTest`)
- [x] P11-T10 Every export owns a unique temporary directory; completion/cancellation removes only that export and launch removes abandoned exports (`ShareFilesTest`)
- [x] P11-T11 Preserve exact JSON numeric tokens and source text for invalid dates; never show an age for an invalid, partial or future birth date; prove the banner, entry detail and PDF input agree (`FormatTest`, `SummaryReaderTest.bannerScreenAndPdfKeepSourceDatesAndClinicalDecimals`)
- [x] P11-T12 `Clear all` surfaces file and key erasure failures (`Saving.UNSAVED`, `storageProblemVisible`) and repeats erasure on `retryStorage()` or before subsequent saves (`EncryptedStoreTest`, `AppViewModelFlowTest`); `PrivacyLogTest` verifies no canary PHI in stdout/stderr, refusals or store errors.

## Phase 13 — Test coverage

- [x] P13-T1 Measure unit-test line coverage with AGP's JaCoCo (`enableUnitTestCoverage` on the debug build type): `./gradlew :app:createDebugUnitTestCoverageReport`, report in `app/build/reports/coverage/test/debug/` (no new dependency). First reading: 60% of lines (821 of 2048); the core (`ips/`, `SummaryStore`, `EncryptedStore`) is above 95%, the Compose screens and `OnePagePdf`, `MainActivity` and `KeystoreKeys` are not covered by unit tests
- [x] P13-T2 Close the gaps in the core with unit tests: `ReaderFallbacksTest`, the read-failure test in `EncryptedStoreTest`, and `AppViewModelFlowTest` (a ViewModel over an in-memory disk; adds the test-only `kotlinx-coroutines-test` 1.9.0, the version Compose and lifecycle already bring). 978 of 2046 lines (48%); `ips/` is fully covered. What is left in the core needs an Android `Context` (`ShareFiles.chooser`, `DocumentFiles.read`) and is in P13-T3
- [x] P13-T3 (2026-11-26: 97.5% of lines, 2041 of 2093, once `OnePagePdf` draws through a `PdfSink` that `OnePagePdfJvmTest` fakes; the platform `PdfDocument` stays in the instrumented `OnePagePdfTest`) Cover the Android-bound code on the JVM with Robolectric (decided: no emulator in CI). Done: Robolectric 4.18.1 and `androidx.test:core` 1.7.0 as test-only dependencies, `isIncludeAndroidResources`, JaCoCo `includeNoLocationClasses` (so Robolectric-run classes count), `AndroidShareTest` (`ShareFiles` chooser, `DocumentFiles.read`) and `AppScreensTest` (`MainActivity` through Load examples, open, About, Clear all): 1579 of 2046 lines (77%). Left: the branches of `SummariesScreen`, `App`, `Words`, `MainActivity`, `SummaryScreen`, `Theme`, `KeystoreKeys` (test through the `KeyProvider` seam). `OnePagePdf` cannot run on the JVM: `PdfDocument` is closed from the start under Robolectric in both graphics modes ("document is closed!"), so its 189 lines stay covered by the instrumented `OnePagePdfTest` only, unless `make()` is split so the drawing takes a `PdfSink` the test can fake

## Phase 14 — Lily Design System

- [x] P14-T1 Adopt Lily's mobile packages (decided: local checkout, composite build). Done: `lily-core` and `lily-compose` in `settings.gradle.kts` and the version catalog, `compileSdk` 37.2, the summary screen's section as `InternationalPatientSummarySection` and the allergy alert as `LilyAlert` (spec §8, "Lily Design System"). The summary screen now draws on `InternationalPatientSummaryLazy` (the lazy container drafted in Lily for this; it composes only the sections on screen), and the entries are `RecordList` records. CI checks out Lily into `lily/` and passes `-Plily.dir` (`android-check.yml`). The theme is Lily's `LilyTheme` (`lily-compose-themes`) inside Material 3, light or dark tokens by the system's appearance (`IpsThemeTest`, 2026-11-27). The contents (M-VIEW-8, 2026-11-27): Lily's, labelled "Contents" in every language, moving to the chosen section (`ContentsTest`). The narrative stays the app's own Show/Hide toggle: Lily's `Disclosure` keeps one label open or closed, and the toggle's words say which. Nothing is left.
- [x] P14-T2 Infant and child ages (done: `Format.ageText` with ICU `MeasureFormat` words, so no new strings; the `age_years` plural was removed from every language; tests at every band edge in `AgeTextTest`; iOS did the same with `ageText` in IPSKit) (spec §4.2 M-VIEW-1): the banner and the PDF header say the age in days, weeks and days, months and days, or years and months by band, not only whole years. Needs the unit words in every language (plurals for day, week, month and year), tests for every band edge, and the same change in both apps.

## Phase 15 — Forgetting a person

- [x] P15-T1 The confirmation says how many summaries Forget this person deletes (M-PEOPLE-4, `AppScreensTest.relationshipsAndForgettingAPerson`). The new string is a machine draft in every language, as the others are.

## Maintenance

- [x] 2026-12-10: Compose BOM 2026.12.00 and Gradle 9.9.3 (from Dependabot PR #18). Kotlin stays at 2.4.21: CodeQL's Kotlin extractor supports only versions below 2.4.30, and with 2.5.0 the `codeql` workflow's Kotlin job fails. AGP stays at 9.5.1: the Lily composite build uses 9.5.1, and Gradle refuses two AGP versions in one build. `kotlinx-coroutines-test` stays at 1.9.0, the `kotlinx-coroutines-core` that Compose BOM 2026.12.00 still brings.
- [x] 2026-12-18: Gradle 9.9.4 (from Dependabot PR #30). Kotlin and AGP are kept as below, and `kotlinx-coroutines-test` at 1.9.0: Compose still brings `kotlinx-coroutines-core` 1.9.0, and the tests should run on the version the app ships.
- [x] 2026-12-19: core-ktx 1.20.0 (Dependabot PR #37).
- [x] 2026-12-19: Dependabot PR #36 closed unapplied: all three updates are still held back as below. `.github/dependabot.yml` ignores them; remove each ignore with its move.
- [ ] Move Kotlin to 2.5 once CodeQL supports it.
- [ ] Move AGP to 9.5.3 together with `lily-design-system-kotlin`, and the Lily revision pinned in `android-check`.

## 25 December 2026 audit

- [x] M-READ-1, M-VIEW-1/4 and M-PEOPLE-1. Check URI schemes, wrong-type targets and year zero.

## 31 December 2026 audit

Findings are numbered as in [the audit](../docs/audits/2026-12-31.md).

- [x] 02, 04: say "Do not give" or "Do not do"; word each dosage on its own, with the patient
      instruction after its text, and say when part is not shown (M-VIEW-4).
- [x] 05, 08: name a linked result with no value; keep linked and component reference ranges.
- [x] 06, 07, 09: keep missing entries and the narrative in the PDF; show a non-final document
      status; take the first registry LOINC code for a section.
- [x] 30, 31: order by `effectiveInstant` and `issued`; word a linked result's status.
- [x] 17: read `ShadowLog` in `PrivacyLogTest`.
- [x] 31, 32: show a description, allergy type, dose and lot number; bound practitioner role
      chains; share one store thread between view models; never read a leftover file as new.
- [ ] Have the new strings and their 64 translations reviewed, the clinical wording first.
- [x] CarePlan activities are shown with their status, refused ones as "Do not give" or "Do not do"
      and never trimmed, and unreadable ones counted (M-VIEW-4).
- [x] Frequency, period, "when" and "as needed" are worded (M-VIEW-4, AU10).
- [x] A component with a name and no value is named (M-VIEW-4).
- [x] The alert warns of unresolved and wrong-type Alerts and Allergies entries, and says the patient
      has died (M-VIEW-1, AU3, AU18).
- [x] Reaction severity and code-only interpretations are worded; a differing reaction substance is
      shown (M-VIEW-4, AU37).
- [ ] Rates, maximum doses and the rest of a repeating timing are not worded ("Dosage not shown in
      full").
