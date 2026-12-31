# AGENTS.md

Guidance for AI agents (and people) working on this project.

Read first: [spec/index.md](spec/index.md) (what; one file per section),
[plans.md](plans.md) (how), [tasks.md](tasks.md) (the checklist). The spec
is the source of truth: a change in behaviour carries a spec edit, a code
edit and a test edit in the same commit, and updates `tasks.md`.

## Rules

- Kotlin only: no `.java` files anywhere. Gradle Kotlin DSL; every version in
  `gradle/libs.versions.toml`.
- AGP 9 built-in Kotlin: do not apply `org.jetbrains.kotlin.android`. Keep
  the Compose compiler plugin at the Kotlin version.
- The core, `app/src/main/kotlin/.../app/ips/`, imports no Android UI/Context
  or `androidx.*` (only `android.icu.*` in `Format.kt` for localized age
  units): Kotlin, `java.*`, kotlinx-serialization, and `lily-core`. Every rule
  that decides what a document says lives there and has a JVM unit test.
  Screens in `ui/` only lay out what `SummaryReader` returns.
- The check (`ips/Check.kt`) mirrors the service's S-API-2
  (`../international-patient-summary-service-with-axum/src/ips.rs`), the web
  viewer's `checkIps` (`src/lib/service/service.ts`) and the iOS app's
  `Check.swift`: same order, codes, pointers and 10 MiB limit. Change all of
  them, and their specs, together.
- §1–§7 of the spec are word for word the same as the iOS app's
  (`../international-patient-summary-app-with-swift/spec/`). Change both, or
  neither; Android-only matters go in `spec/android.md`.
- No network: never add `INTERNET` or any network permission, and no
  library that brings one (`ManifestTest` checks the merged manifest).
- Patient data is saved only in the encrypted store (spec M-STORE-1..5):
  `EncryptedStore`, AES-256-GCM files in `noBackupFilesDir/store/` under a
  non-exportable Android Keystore key (`KeystoreKeys`), using only
  `javax.crypto` and `android.security.keystore` (no `androidx.security` or
  other crypto library). No other file (except the share file in
  `cacheDir/share/`, on a Share tap), no database, no DataStore or
  SharedPreferences for patient data, no backup or device transfer.
- Never log document content, names or identifiers; the app writes no logs.
- File names never contain the patient's name or identifiers.
- Narrative is shown as plain text (`Narrative.plainText`); never a WebView.
- Every interface string is in `res/values/strings.xml`, with plurals for
  counts, and in every `values-*/` language folder (`TranslationsTest`
  checks). Edit translations in `../international-patient-summary-app-translations/languages/`
  and run `python3 translations.py generate`, never `values-*/` by hand;
  clinical text is never translated. Every icon button has a
  content description; titles use `semantics { heading() }`; touch targets
  are at least 48 dp; text sizes in `sp` (Material typography).
- Allergies are never behind a collapsed control. Statuses are words; colour
  only reinforces.
- Supply chain: use only versions published at least two days ago (check the
  `.pom` `Last-Modified` on Google Maven or Maven Central, or the
  distribution's for Gradle and SDK platforms). Never bump to "latest"
  without checking. Lint's version-freshness checks are off for this reason.
- Lint runs with warnings as errors; fix the cause, and only switch a check
  off in `app/lint.xml` with a comment saying why.
- Keep this file under 40 kB, and `llms.txt`/`llms.json` current when files,
  commands or features change.
- Commit or push only when asked.

## Lily

The app depends on Lily Design System from a local checkout (composite build, spec
`android.md`, "Lily Design System"). Put it at `~/git/lilydesignsystem/lily-design-system`
or pass `-Plily.dir=<path to lily-design-system-kotlin>`. The Android SDK it needs is found
through `ANDROID_HOME`, not Lily's `local.properties`. If the checkout is ahead of the
revision CI pins and Gradle refuses the build, see the root
[AGENTS.md](../AGENTS.md) Verify section.

## Verify before you finish

```sh
./gradlew :app:testDebugUnitTest :app:assembleDebug :app:lintDebug
```

Coverage of the unit tests (JaCoCo, built into AGP; tasks.md Phase 13):
`./gradlew :app:createDebugUnitTestCoverageReport`, then
`app/build/reports/coverage/test/debug/index.html`.

All must pass. The JDK must be 21 or later; `local.properties` names the
SDK. When a screen changes, also run the Compose smoke test (`SmokeTest`),
which needs a running emulator or phone (for example `emulator -avd
Pixel_10_API_37`) and empties the app's saved summaries:

```sh
./gradlew :app:connectedDebugAndroidTest
```

Then stop the daemon (`./gradlew --stop`) and the emulator (`adb emu kill`).

## Where things are

- Check, refusal codes and pointers: `ips/Check.kt`
- Reference resolution: `ips/BundleIndex.kt`
- Section registry: `ips/Sections.kt`
- Absent/unknown mapping: `ips/Absent.kt`
- Bundle to Summary: `ips/SummaryReader.kt`, `ips/EntryReader.kt`
- Words for codes, names, dates, quantities: `ips/Format.kt`
- Same person (M-PEOPLE-1): `ips/People.kt`; relationships: `SummaryStore.kt`
- Encrypted store (M-STORE): `EncryptedStore.kt`, `KeystoreKeys.kt`; loaded and saved by `AppViewModel.kt`
- Navigation and state: `AppViewModel.kt`; screens in `ui/`
- Share: `ShareFiles.kt`, `res/xml/share_paths.xml`
- One-page PDF (M-PDF-1..3): rules and fitting in `ips/OnePage.kt`; words, layout and drawing in `OnePagePdf.kt`
- Privacy cover and share sheet: `MainActivity.kt`
- Open from another app (M-LOAD-4): `Incoming.kt` (which part of the intent), `MainActivity.openIncoming`,
  `DocumentFiles.kt` (the size-first read shared with Import file and drops); filters in the manifest
- Fixtures: `app/src/main/assets/examples/` and `app/src/test/resources/fixtures/`
  (the same five files as the service's `tests/fixtures/`)
