# Changelog

## 0.2.12 — 2027-01-02

- No change to the app; the version moves with the other projects.

## 0.2.11 — 2027-01-02

- No change to the app; the version moves with the other projects.

## 0.2.10 — 2027-01-01

- Say "Do not give" or "Do not do" for `doNotPerform`, and never count such a medicine as current or trim it from the PDF.
- Word each dosage on its own line, add a different patient instruction after its text, and say when a dosage is not shown in full.
- Show a document status that is not final. Name linked results with no value, and keep their reference ranges.
- Keep missing entries, with the section's narrative, in the PDF. Recognise a section by the first LOINC code the app knows.
- Order entries by instants and issue dates.
- Show a care plan's activities, and name a result component with no value.
- Word a dosage's frequency, period, "when" and "as needed", reaction severity, a reaction's substance and code-only interpretations.
- Write a frequency of one as "1 time every …" in English.
- Warn beside the allergy alert of entries that cannot be found or are not allergies or alerts, and say when the patient has died.

## 0.2.9 — 2026-12-29

- Show "Stated by the patient" for `PATAST`-marked section entries, alerts, statements of absence and individual linked observations (including nested `hasMember` results) on screen and in PDFs, preserving written decimal precision.
- Align versioned reference resolution, JSON input limits, narrative parsing, report conclusions, timing periods, interpretations, consent decisions and vaccine forecasts with the shared reader fixtures.
- Add paste interruption handling and longer share-sheet waits in UI tests, and expand app unit test coverage to 95.01%.

## 0.2.8 — 2026-12-27

- Report failed file deletion after an index write and retry cleanup on the next save.
- Display linked results alongside direct and component values. Preserve reported digits and keep current medicines and doses in PDFs across sections. Align subject whitespace checks with the other readers.

## 0.2.7 — 2026-12-26

- Continuous integration builds against the Lily Design System of 24 December. No change to the app.

## 0.2.6 — 2026-12-26

- No change to the app: it keeps the version number of the other projects.

## 0.2.5 — 2026-12-25

- An unmatched URL can no longer select a local patient by ID. Medication and device references
  use the supplied display when the target is missing or has the wrong resource type.

## 0.2.4 — 2026-12-24

- The PDF loses nothing of a text taller than a page. An allergy list written as one long narrative was cut off at
  the end of its page; it now runs on to further pages, cut at the end of a line.

## 0.2.3 — 2026-12-24

- Two tests wait for an alert, or the share sheet, to appear rather than for a fixed time. No change to the app.

## 0.2.2 — 2026-12-24

- Continuous integration builds against the Lily Design System of 20 December. No change to the app.

## 0.2.1 — 2026-12-23

- The PDF's box prints the text of an allergies or alerts section that has no entries, and keeps a scoped "no known"
  listed beside other allergies.
- Every launch empties the incoming files folder, and several files sent at once all open.
- The app says when a summary could not be shared.
- A reference is matched by the same rule as the other readers: an `id` with a character FHIR does not allow is none.
- Dates format with reused formatters: a long document opens several times faster.
- Narrative text reads better: each block is a line, table cells are joined by " | ", comments and markup no longer
  show, and all of HTML's named entities are decoded. Both apps follow the same rules.
- An entry nothing names, such as a medicine whose reference leads nowhere, says it has no description.
- A vaccine forecast shows its date.
- An allergy with no code takes the name of the substance its reaction gives.

## 0.2.0 — 2026-12-20

- `clinicalStatus` and `verificationStatus` select from their HL7 `CodeSystem`; duplicate `#id` contained references stay unresolved; `Clear all` surfaces directory/Keychain erasure failures and retries on `Try again` (M-STORE-4/5); `openIncoming` removes only files inside `Documents/Inbox`; added `PrivacyLogTests`.
- Forget this person now says how many summaries it deletes (M-PEOPLE-4).
- An ambiguous reference now resolves to nothing, never to the first match; the
  Composition's own `#id` references resolve; and an `emptyReason` counts only
  from `list-empty-reason`.
- Theme: the summary and About wear Lily's `LilyThemes` (`.lilyTheme`), with
  Lily's light or dark tokens by the system's appearance.
- Contents (M-VIEW-8): Lily's list of the summary's sections after the banner,
  "Contents" in every language; choosing one scrolls the summary to it.

- About and the summary are SwiftUI (`AboutView`, `SummaryView` on Lily's `InternationalPatientSummary`, hosted in the UIKit navigation stack, with Share's menu and sheet in UIKit); the list screen stays UIKit until it moves.
- App icon and accent colour, the same design as the Android app's.
- Share as PDF: a one-page summary for people by the web viewer's rules (identity, alerts and
  allergies first, sections by clinical priority, trimmed to fit and saying what is not shown),
  Letter or A4 (M-PDF-1..3).
- Open in: a JSON file from Files, Mail, Safari or another app opens like an import, with the same
  size-first check and refusal alert; iOS's copy is deleted once read (M-LOAD-4).
- Works offline and after a restart: every summary and relationship is saved
  on the device in an encrypted store (AES-256-GCM, a Keychain key for this
  device only, out of backups); Delete, Forget and Clear all delete the files,
  and Clear all the key (M-STORE-1..4). The app's privacy words say so in
  every language.
- Families and carers: the list is grouped by person (M-PEOPLE-1, M-PEOPLE-2);
  each person can be given their relationship to the reader, shown in the
  heading and the banner (M-PEOPLE-3), and forgotten at once (M-PEOPLE-4).
- With more than one person open, Share first names whose summary it is (M-SHARE-2).
- iPhone Duo: the layout follows the window, folded or unfolded (M-TAB-1, M-TAB-4).
- Screenshots and UI tests on the newest runtime and iPhone (spec §8.4).
- Tablets and wide windows: the list beside the open summary (M-TAB-1).
- Hardware keyboard shortcuts to import, paste, load the examples and delete (M-TAB-2).
- Drop a JSON file or text onto the list to open it, through the same check (M-TAB-3).
- A known section is headed with the app's name in the reader's language, the document's own title beneath (M-VIEW-3).

- Every interface string in 65 localizations, the languages of the
  repository's `locales/` folder (spec M-I18N-2). Machine-translated and
  marked `needs_review`; `CatalogTests` checks every key and placeholder.
- The home-screen name in every language (`App/InfoPlist.xcstrings`).

## 0.1.0

First implementation of the specification (spec/index.md).

- UIKit app in Swift 6, built in code (no storyboards; SwiftUI was ruled out then, UIKit is now the fallback), for
  iPhone and iPad on iOS 18 and later.
- `IPSKit`, a Foundation-only Swift package: the service's S-API-2 check
  (same codes and pointers), reference resolution, the IPS 2.0.1 section
  registry, absent-data states, and formatting, with 32 Swift Testing tests
  over the five IG examples.
- Summaries list, summary screen (alerts, patient, document, sections in
  Composition order, missing required sections), About with Clear all.
- Import a JSON file, paste, or load the five bundled examples; share the
  exact bytes through the share sheet.
- In memory only; no network; privacy cover in the app switcher; privacy
  manifest declaring no tracking and no data collected.
- XCUITest end-to-end tests, including the largest accessibility text size.
- Ideas taken from the MyIPS user guide are listed in spec §1.1.
