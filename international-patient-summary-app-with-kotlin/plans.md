# Plan

How the specification ([spec/index.md](spec/index.md)) gets built.
[tasks.md](tasks.md) is the checklist. Each phase ships on its own; later
phases come from [spec §1.1](spec/purpose.md), the MyIPS ideas this version
leaves for later. Each is a spec change first, made in the iOS app's spec
too where it touches §1–§7.

## Reader checks, 29 December 2026

Check patient attribution against two allergies with the same name.
Keep the label with the marked entry in mobile alerts, rows and PDFs.

Check that an unnamed high-criticality allergy stays in the alert beside
one named only by a later reaction.

Check the version before choosing between a literal URL and the same
URL without its history suffix. Test ties and malformed target fields
against the shared patient cases.

Compare the plain text of the shared allergy and patient story before PDF layout.

Prefer the resolved author and the identifier type in all three readers.
Use the same medicine for naming and absence. Ignore empty inline concepts
and keep a competing reference from hiding a named medicine.
Compare both parts of a patient identifier independently. Exercise name
matching on the same date and on different dates with both mobile apps.

Scan incoming JSON before decoding merges duplicate keys. Check Unicode
escapes and nesting without changing numeric text. Use the previous
parser rules for authenticated summaries on launch and retry.
Remember missing comment, script and style closers within one narrative.

## Second audit review, 28 December 2026

Use the same fixtures for report conclusions, contained panels, exact subject matching, Alerts
and Plan of Care. Keep the original decimal tokens when reading fixtures.
Exercise consent exceptions, vaccine forecasts and repeated interpretations
in shared cases and verify the words on screen and in the PDF.
Use shared cases for period bounds and for condition and allergy timing.
Check labelled ages and ranges on screen and in the PDF.
Keep temporal values and a missing-link notice on the same row as the
report or panel, on screen and in PDFs.
Check age at the end of February and flag duplicate translations for review.

Check the lazy list by scrolling to each person. Verify the PDF belongs to
one share directory and the chooser removes that directory when closed.

## Release readiness

Exercise the same linked and mixed result cases on screen and in PDF
output. Force PDF overflow with a current medicine outside Medications.
On Android queue Clear all between requesting and finishing a retry read.

Test individual deletion when the index succeeds but cleanup fails.
Check the shared Unicode subject cases before resolving the patient.

Prioritize storage failure recovery, clinical display parity and language review
before the network and authoring phases. The [mobile release plan](../plan.md)
sets the acceptance criteria and the [shared checklist](../tasks.md) tracks them.
Storage recovery and display parity are complete: both apps preserve the exact
JSON token for clinical numbers, keep invalid date source text, and derive an
age only from a valid full birth date.

## Phase 1 — Viewer (version 0.1, done)

Open, check, show, share, forget. The `ips` package holds every rule that
is not Android, so it is tested on the JVM without an emulator. Proven by
[spec §9](spec/verification.md).

## Phase 2 — Translations

Every language of the repository's `locales/` folder (spec M-I18N-2) as
`values-*/strings.xml`, machine-translated first, with the same review rule
(a clinician who reads the language checks every string before release),
and a generated locale config so Android 13's per-app language setting
offers them. Welsh and Arabic plurals need all six quantities.

## Phase 3 — Open from other apps

An `ACTION_VIEW` and `ACTION_SEND` intent filter for `application/json` and
`application/fhir+json`, so "Open with" from Files, Gmail and Chrome reaches
the app; the same check and 10 MB limit. Done: the same reader as Import
file (`DocumentFiles`), one activity (`singleTask`) so one store, and no
`text/plain` or catch-all type (spec §8.3).

## Phase 4 — A PDF for people

The web viewer's one-page PDF rules (its spec §6.7, `src/lib/export/pdf.ts`):
identity, alerts, allergies and current medications are never trimmed.
Done: the rules (content, priority, plans, fitting with a page counter) in
the core (`ips/OnePage.kt`) with JVM tests; measured and drawn with
`StaticLayout` and `android.graphics.pdf.PdfDocument` and the system fonts
(`OnePagePdf.kt`), no new dependency; Share offers the file or the PDF,
shared like the JSON (spec M-PDF-1..3, §8.3). Every export owns a unique
temporary directory; completion or cancellation removes that export only,
and the next launch clears any abandoned directories.

## Phase 5 — SMART Health Links and QR codes

Scan a QR code (CameraX with ML Kit barcode scanning, on-device) or paste a
link, ask for the passcode, fetch and decrypt the IPS (JWE, `A256GCM`). This
is the app's first network use: it needs a spec change to M-PRIV-1, the
`INTERNET` permission with a review, and fetches only the link the person
gave. Showing one's own summary as a QR code follows.

## Phase 6 — Keep summaries (opt-in)

Superseded by Phase 11: the store is always on, so the app works offline and
after a restart.

## Phase 7 — Write your own summary

MyIPS's sections (My Details, Medications, Allergies, Health Concerns, and so
on), with "none known" toggles, building a valid IPS 2.0.1 Bundle that passes
M-CHECK-1. Needs a terminology source (SNOMED CT, LOINC) that works offline,
and a clinical-safety review.

## Phase 8 — The service

Open from and save to `international-patient-summary-service-with-axum` once
it has authentication (its P3); the same API contract (its spec §4).

## Phase 9 — Tablets

The list beside the open summary in a wide window (spec M-TAB-1), then a
hardware keyboard's shortcuts and dropping a file onto the list, each
through the same check as every other way in. Phone behaviour is unchanged.

## Phase 10 — Families and carers

One person often reads summaries for several: their children, their
parents, someone they care for. The list is grouped by person (spec
M-PEOPLE-1, M-PEOPLE-2), matched in the `ips` core (`People`) by a shared
identifier or by name and birth date, so it is tested on the JVM. Each
person can be given a relationship and forgotten at once (M-PEOPLE-3,
M-PEOPLE-4); the relationship is the app's note, kept (encrypted on the phone since Phase 11) in
`SummaryStore` beside the summaries and never shared. Share asks first when
more than one person's summaries are open (M-SHARE-2), and folding keeps
everything (M-TAB-4).

## Phase 11 — Encrypted on-device store

The app must work offline and after the phone restarts, so every open
summary and every relationship is saved on the phone, encrypted (spec
M-STORE-1..5, M-PRIV-1, M-PRIV-3). `EncryptedStore` keeps each summary's
exact bytes and an index (order, ids, relationships) in their own
AES-256-GCM files in `noBackupFilesDir/store/`, with a fresh nonce for each
write and the file's role as additional data, under one non-exportable key
in the Android Keystore (`KeystoreKeys`). It uses only `java.*` and
`javax.crypto`, so it is tested on the JVM with a plain AES key. At launch
each summary is checked again; confirmed damage is deleted, while a
temporary key or file access failure leaves every file alone. A failed
summary or index write keeps the full state open and offers a localized
retry that writes its exact bytes and relationships. Delete, Forget this
person and Clear all delete the files at once; Clear all deletes the key.
`AppViewModel` loads and saves on one background thread, in order. Backup
and device transfer stay off.

## Phase 13 — Test coverage

Measure unit-test line coverage with AGP's JaCoCo report, cover core edge cases
on the JVM, and cover Android-bound UI and PDF drawing with Robolectric 4.18.1
(`OnePagePdfJvmTest`, `AppScreensTest`, `AndroidShareTest`).

## Phase 14 — Lily Design System

Adopt `lily-core`, `lily-compose`, and `lily-compose-themes` from the local
composite build (`-Plily.dir` or sibling checkout), using
`InternationalPatientSummaryLazy`, `InternationalPatientSummarySection`,
`LilyAlert`, `RecordList`, `LilyTheme`, and the contents navigation. Format
infant and child ages in days, weeks, months, or years by band with ICU
`MeasureFormat`.

## Phase 15 — Forgetting a person

Confirmations for Forget this person state how many summaries will be deleted
(M-PEOPLE-4).

## 25 December 2026 audit

Check the referenced type before reading a medicine or device. Apply one full-date check to age and patient grouping.
