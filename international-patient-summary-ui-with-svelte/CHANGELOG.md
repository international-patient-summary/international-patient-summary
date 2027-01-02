# Changelog

## 0.2.12 — 2027-01-02

- Lily `svelte-headless` 0.27.2, `svelte-picker-bar` 0.13.2 and `themes` 0.18.1.
- `svelte` 5.64.0, `@sveltejs/kit` 3.7.1, `adapter-static` 4.0.3, `@sveltia/i18n` 1.7.0, `dompurify` 3.5.3, `eslint-plugin-svelte` 3.25.0 and `eslint-config-prettier` 10.3.0.

## 0.2.11 — 2027-01-02

- Lily `svelte-headless` 0.26.0, `svelte-picker-bar` 0.13.1, `themes` 0.18.0 and `typescript-eslint` 8.79.0.
- Leave one theme rule (`.record-editor-error-summary > p + p`) out of the vendored themes: since themes 0.17.0 it doubled the time to render a large document. The app's stylesheet spaces those paragraphs instead.

## 0.2.10 — 2027-01-01

- Say "Do not give" or "Do not do" for `doNotPerform`, on screen and in every export; never count such a medicine as current. Word care plan activities with their status.
- Word each dosage separately and say when part of one is not shown. Keep "Entered in error" on a voided panel that also gives a reason for no value.
- Show the document's section titles in Markdown and PDF, recognise a section whose registry code is not first, keep a report's results with it in the PDF and count the inactive allergies and alerts it leaves out.
- A malformed coding no longer stops a document opening. Show procedure ages, family history, contraindicated vaccines and that sampled data is not shown; keep superscripts; print a current identifier.
- Clearing a reaction keeps its substance. Load errors no longer quote the document.
- Show the substance a reaction names beside an allergy's own name. Mark the status words inside list items with the interface's language. A dosage period with no stated frequency is once in it.
- Write a frequency of one as "1 time every …" in English.
- Limit the subject reference, patient `fullUrl` and patient id that the list reads, as the service does.
- Remove the unused TypeScript 7 packages and the standalone CI workflow; type-check `locales/`.

## 0.2.9 — 2026-12-29

- Keep patient attribution on marked statements of absence in the viewer, Markdown and PDF exports, and mark the locale on nested result source labels.
- Keep narrative-only sections (including patient story) and unnamed high-criticality allergies visible, protect malformed dosage lists and sole allergy substances during edits, and align tour UUID lookup, list limits and versioned reference resolution with the service.
- Align clinical exports (report conclusions, timing bounds, interpretations, consent decisions and vaccine forecasts) with the shared reader fixtures.

## 0.2.8 — 2026-12-27

- Keep current medicines in PDFs across sections. Show nested result attribution and reference ranges in exports.
- Preserve numeric precision and array positions through YAML conversion. Check the original Composition and guard against conflicting condition edits.
- Release closed documents, flag incomplete lists and distinguish a successful save or deletion from a failed refresh. Show the 10 MiB limit consistently.
- Update pnpm to 11.29.1.

## 0.2.7 — 2026-12-26

- `@lilydesignsystem/svelte-headless` 0.24.0, `@lilydesignsystem/svelte-record-editor` 0.4.0, `@sveltia/i18n` 1.6.1, `@sveltejs/kit` 3.7.0 and `vite` 8.4.6. No behaviour change.

## 0.2.6 — 2026-12-26

- No change to the viewer: it keeps the version number of the other projects.

## 0.2.5 — 2026-12-25

- Renaming a patient or clinical entry updates only references that resolve to that entry in context.
  Editing a medicine preserves hidden dosage details and resources of the wrong type.
- Unmatched URLs no longer select local patients. A broken report link cannot hide an allergy.
- Results retain large exponents and show absence reasons even when a unit is present.
  YAML input preserves hexadecimal and octal integers and requires string mapping keys.

## 0.2.4 — 2026-12-24

- The PDF chooses a font for each run of text: one Chinese character no longer takes the letters `ŵ` and `ŷ`, or bold, from
  the rest of the page.
- When neither font can draw a character (Arabic, Hebrew, Devanagari, Thai and Hangul among them), the PDF says so on the
  page, and the viewer warns before the download. Such names and allergies used to print as empty boxes with no word.

## 0.2.3 — 2026-12-24

- `katex` 0.18.10, which only the tests use (through `markdownlint`), for its security fix. No behaviour change.

## 0.2.2 — 2026-12-24

- SvelteKit 3.6.0 and `adapter-static` 4.0.2. No behaviour change.

## 0.2.1 — 2026-12-23

- Going to Home from another page sets the page title again, so the browser tab and screen readers no longer name the page left.
- Lily `svelte-picker-bar` 0.13.0 (`labels` is now `messages`), Svelte 5.63.0, Vite 8.4.5, DOMPurify 3.5.2. No behaviour change.
- The PDF writes `>=`, `<=` and `~`: its fonts draw ≥, ≤ and ≈ as the same empty box.
- The banner and the PDF say when an allergy or alert could not be found, and name an entry of another type; "No active
  allergies" never appears while one is unresolved. The PDF prints an allergies or alerts section written only as text.
- An entry or a result listed twice no longer stops the document showing.
- Opening a stored summary that cannot be shown keeps the document on Home, and a late answer never replaces a later one.
- Editing keeps what it does not show: the authors' section text however it begins, a given name only the whole-name text
  has, and a reaction's description. An untouched time of day no longer blocks correcting the other date.
- A null in a list, an entry of an unknown shape or a very small number no longer stops the page; what cannot be shown is
  named in its place.
- "Stated by the patient" also shows in the banner, results and timeline, and a report's status and conclusion in every layout.
- A file that is not UTF-8 is refused, not opened with damaged letters. A document too large for the service is said to be so.
- Markdown prints the text of a section that has no entries, and the PDF says to see it, not "Recorded".
- Deleting a stored summary names it and keeps keyboard focus; a failed save shows only beside its document.
- The timeline shows the date of every entry that has one.
- The app's own words inside a document of another language are marked with the app's language, and Arabic, Hebrew or Urdu
  text runs from the right while numbers and English beside it stay in order.
- No PDF downloads once its document is closed or edited.
- An allergy with no code takes the name of the substance its reaction gives.

## 0.2.0 — 2026-12-20

- `@playwright/test` 1.66.1; removed the stale `dompurify@3.4.18` release-age exemption.
- **Edit an allergy, a problem or a medication statement** (spec §6.12), in memory. The entry is marked "Stated by the
  patient" (security label `PATAST`), loses a code that no longer matches, and the change is noted in the section's
  text. Any entry with that label now says so on screen and in the Markdown and PDF. Not reviewed by a clinician.
- The document details no longer overlap: each has its own row.
- **Edit patient details** (spec §6.11): name, date of birth, gender and contacts, in a copy held in memory until
  exported or saved. The copy gets a new document identifier and loses any signature; the viewer, print, Markdown and
  PDF say it was edited.
- Lily `svelte-headless` 0.23.0, `svelte-picker-bar` 0.12.0 and `themes` 0.16.0, and `svelte-record-editor` 0.3.0. The access key fields on the tour and service pages carry
  their hint, error and invalid state, and a refused tour key returns focus to its field.
- Preserved written exponent tokens (`1e-21`, `1e+21`) and leading-zero YAML decimals (`04.00`) across screen, Markdown, PDF, JSON and YAML; rendered nested `Observation.hasMember` subpanels at every depth; selected `clinicalStatus`, `verificationStatus` and `dataAbsentReason` by HL7 `CodeSystem`; left duplicate `#id` contained references unresolved; preserved Home documents across service/tour sign-ins and kept save status/errors visible if a save triggers `401` expiry.
- **For one person's own service** (2026-12-05): `/service/` takes an access key;
  OIDC sign-in, token renewal and provider sign-out are removed, with
  `VITE_IPS_OIDC_ISSUER` and `VITE_IPS_OIDC_CLIENT_ID`. A build may name a
  loopback `http` service. The tour asks for the public key `example`. Entries
  below that mention sign-in at a provider describe earlier work.
- Reactions of differing severity each keep their own, and a scoped "no known"
  statement beside other entries also shows in the banner, Markdown and PDF.
- The service page says why a stored summary did not open.
- Laboratory results are shown with all their written precision, on screen, in
  an entry's source, Markdown and PDF (F-VIEW-8). Doses are unchanged.
- Numbers keep their written digits in JSON and YAML exports from either input
  format, and to and from the service (F-EXP-1).
- An ambiguous reference now resolves to nothing, never to the first match; the
  Composition's own `#id` references resolve; and an `emptyReason` counts only
  from `list-empty-reason`.
- `/service/` (spec §6.10): sign in to the backend's identity provider with OIDC
  and PKCE (no library; the token in memory only, only the pending sign-in in
  sessionStorage across the redirect), then store a JSON or YAML file, list,
  open, delete and sign out over `HttpService`. Configured with `VITE_IPS_*` at
  build time; the development server uses the backend's local defaults. The
  header links to it only when a service is configured. `.tour-error` now uses
  the theme's error text colour (it failed colour contrast).
- "Save to service" shows its confirmation or error beside that document only: an
  error from the service page no longer appears on Home.
- Sign out at the provider too (F-SIGN-9): the ID token, in memory only, is the
  hint for its end-session endpoint, which returns to `/service/`.
- Token renewal (F-SIGN-8): an ending access token is renewed with the refresh
  token, held in memory only, once for every call that needs it; a refused
  renewal ends the session.
- "Save to service" in the viewer while signed in (F-SIGN-7): stores the open
  document as loaded; not offered for a document opened from the service.

- `HttpService` (spec §6.9): the backend's API as `IpsService`, with a bearer
  token, no caching or cookies, problems as `ServiceError` (code and pointer),
  and `list()` paging through the backend's `GET /fhir/Bundle`. The tour and it
  share `listingOf`. Sign-in and the pages that use it come next (P9-T8).

- Markdown export passes markdownlint (checked in the tests): URLs in clinical text are
  escaped so they never become links, absent states are plain words, and empty table
  cells use the compact `| |` (F-EXP-2).

## 0.1.0

First implementation of the specification (spec/index.md).

- Public, backendless tour at `/tour/` (spec §6.8): demonstration sign-in as
  `example@example.com`, an in-memory `TourService` that keeps the backend
  service's API contract, Lily `Tour`, `StepList` and `DocumentList`, in all
  four locales, with unit, e2e and axe tests.
- Header links now mark the current page under `trailingSlash: 'always'`.

- SvelteKit 3 + Svelte 5 static app (adapter-static, fully prerendered,
  client-rendered), strict Content-Security-Policy.
- Lily Design System 0.9.0 headless components, including the medical record
  lists, `MedicationView`, `ObservationView`, `MedicalBanner`,
  `AddressographBox` and `AgeView`; PickerBar 0.6.0 for theme, language, text
  size and share.
- Loading from file, drag-and-drop, paste, https URL, and the five IG 2.0.1
  examples; JSON and YAML (YAML 1.2 core schema).
- Patient banner, document details, contents, all 16 IPS sections plus a
  generic fallback, distinct absent states, narrative, source JSON, codes.
- Exports: JSON, YAML (both lossless), Markdown, one-page PDF with priority
  trimming and a never-trimmed must-show set.
- Locales: cy-001, en-US, en-GB, zh-CN (Welsh and Chinese machine-drafted,
  pending clinical review).
- Procedures and immunizations: optional timeline view (`TimelineList`).
- Tests: 120 vitest (unit, component, locale, export incl. PDF text
  extraction); 65 Playwright (loaders × fixtures, YAML = JSON rendering,
  locales, keyboard, print, axe in light/dark themes and all four locales,
  privacy, budgets).
