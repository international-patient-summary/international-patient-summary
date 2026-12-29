# Plan

How the specification (spec/index.md) gets built. [tasks.md](tasks.md) is the
checklist. Each phase ships on its own; later phases come from spec §1.1,
the MyIPS ideas this version leaves for later. Each is a spec change first.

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

Use the service's 127-level JSON limit for imports. Preserve the previous
128-level limit for authenticated summaries so an update cannot discard them.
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

## Release readiness

Exercise the same linked and mixed result cases on screen and in PDF
output. Force PDF overflow with a current medicine outside Medications.

Test individual deletion when the index succeeds but cleanup fails.
Check the shared Unicode subject cases before resolving the patient.

Prioritize storage failure recovery, clinical display parity and language review
before the network and authoring phases. The [mobile release plan](../plan.md)
sets the acceptance criteria and the [shared checklist](../tasks.md) tracks them.
Storage recovery and display parity are complete: both apps preserve the exact
JSON token for clinical numbers, keep invalid date source text, and derive an
age only from a valid full birth date.

## Phase 1 — Viewer (version 0.1, done)

Open, check, show, share, forget. `IPSKit` holds every rule that is not
UIKit, so it is tested without a simulator. Proven by spec §9.

## Phase 2 — Translations

Every language of the repository's `locales/` folder (spec M-I18N-2) in
`Localizable.xcstrings`, machine-translated first and marked `needs_review`,
with the same review rule (a clinician who reads the
language checks every string before release). A display-language picker
only if per-app language in iOS Settings proves not enough.

## Phase 3 — Open from other apps

`CFBundleDocumentTypes` for `.json` and a UTI for `application/fhir+json`,
so "Open in…" from Files, Mail and Safari reaches the app; the same check,
the same 10 MB limit.

## Phase 4 — A PDF for people

The web viewer's one-page PDF rules (spec §6.7 there): identity, alerts,
allergies and active medications are never trimmed. Rendered with
`UIGraphicsPDFRenderer`, shared like the JSON. Every export owns a unique
temporary directory; completion or cancellation removes that export only,
and the next launch clears any abandoned directories.

## Phase 5 — SMART Health Links and QR codes

Scan a QR code (VisionKit `DataScannerViewController`) or paste a link,
ask for the passcode, fetch and decrypt the IPS (JWE, `A256GCM`). This is
the app's first network use: it needs a spec change to M-PRIV-1, a
network-permission review, and fetches only the link the person gave.
Showing one's own summary as a QR code follows.

## Phase 6 — Keep summaries (opt-in)

Phase 12 superseded this proposal. The encrypted store is always on.

## Phase 7 — Write your own summary

MyIPS's sections (My Details, Medications, Allergies, Health Concerns, and
so on), with "none known" toggles, building a valid IPS 2.0.1 Bundle that
passes M-CHECK-1. Needs a terminology source (SNOMED CT, LOINC) that works
offline, and a clinical-safety review.

## Phase 8 — The service

Open from and save to `international-patient-summary-service-with-axum`
once it has authentication (its P3); the same API contract (its spec §4).

## Phase 9 — Tablets

The list beside the open summary in a wide window (spec M-TAB-1), then a
hardware keyboard's shortcuts and dropping a file onto the list, each
through the same check as every other way in. Phone behaviour is unchanged.

## Phase 10 — Families and carers

One person often reads summaries for several: a parent for their children,
an adult for their parents, a carer for the people they look after. The
list groups summaries by person (spec M-PEOPLE-1, M-PEOPLE-2), each person
can be given their relationship to the reader (M-PEOPLE-3) and forgotten
at once (M-PEOPLE-4), and Share names the patient first when more than one
person is open (M-SHARE-2). People and relationships are saved with the
summaries in the encrypted store (Phase 12).

## Phase 11 — iPhone Duo

The folding iPhone: one screen at a time folded, the list beside the
summary unfolded (M-TAB-1), and nothing lost on folding or unfolding
(M-TAB-4). Screenshots move to the newest runtime and iPhone (spec §8.4).

## Phase 12 — Encrypted on-device store

So the app works offline and after a restart, every summary and
relationship is saved on the device, encrypted (spec §5.2, M-STORE-1..5):
AES-256-GCM files under a Keychain key that never leaves the device, out of
backups. Deleting deletes the files; Clear all deletes the key too. The
repository's rule changed with it (root AGENTS.md): the mobile apps may keep
patient data, on the device only and encrypted; nothing else persists it. A
failed write leaves the summaries open and offers a localized retry of the
complete state. A temporary key or file access failure preserves every
encrypted file until the store can be read and merged.

## Phase 13 — Test coverage

Measure line coverage for `IPSKit` and `IPSApp`, add edge-case suites in
`IPSKitTests`, and add hosted Swift Testing unit tests in `IPSAppTests`
(`AppTests/`).

## Phase 14 — SwiftUI first and Lily Design System

Adopt `LilyCore` in `IPSKit` and `LilyUI` / `LilyThemes` on the SwiftUI summary
and About screens, keeping UIKit only where SwiftUI cannot handle the job (the
list screen's drop target, split-view selection, swipe/context menus, VoiceOver
actions, and keyboard shortcuts). Format infant and child ages in days, weeks,
months, or years by band.

## Phase 15 — Forgetting a person

Confirmations for Forget this person state how many summaries will be deleted
(M-PEOPLE-4).


## 25 December 2026 audit

Use the shared reference cases for unfamiliar schemes and check medication and device targets before reading their concepts.
