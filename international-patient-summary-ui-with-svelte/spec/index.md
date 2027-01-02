# International Patient Summary UI with Svelte — Specification

Living specification for `international-patient-summary-ui-with-svelte`.
Companion files: [../plans.md](../plans.md) (the phased plan) and
[../tasks.md](../tasks.md) (the checklist). When work lands that changes
anything claimed here, update this file in the same commit.

Status: version 1 implemented, 2026-11-15, with the public tour (§6.8) added
the same day (see [../CHANGELOG.md](../CHANGELOG.md)). The backend is
[`international-patient-summary-service-with-axum`](../../international-patient-summary-service-with-axum/);
this viewer works without it.
Open before release: clinical review of the cy-001 and zh-cn wording
(P7-T4) and clinical-safety review of entry editing (§6.12, P10-T4) before clinical release.

## 1. Purpose

A browser-based viewer that takes an HL7 FHIR International
Patient Summary (IPS) document and renders it as an accessible,
clinician-friendly page. The person may
correct the patient details (§6.11) and their allergies, problems and
medication statements (§6.12) in a copy held in memory. Its audience is a clinician seeing an unfamiliar
patient — typically across a border or care setting — who needs the
essentials fast: what the patient takes, what they react to, and what
they have.

The viewer is a reference application: it shows how to build a real
clinical view on the Lily Design System Svelte packages, and it doubles
as a practical tool for inspecting IPS bundles during implementation and
testing.

## 2. Background: what the International Patient Summary is

The IPS is "a minimal and non-exhaustive patient summary dataset,
specialty-agnostic, condition-independent, but readily usable by
clinicians for the cross-border unscheduled care of a patient."

- **Standards family.** The abstract dataset is ISO 27269 (International
  Patient Summary); edition 2, ISO 27269:2025 (September 2025), replaced
  the 2021 edition and added the Alerts and Patient story data blocks.
  It is maintained with CEN under the Vienna Agreement and adopted in
  Europe as EN ISO 27269. HL7 publishes two
  implementations: the FHIR IPS Implementation Guide (this viewer's
  target) and a CDA R2 IPS guide (out of scope).
- **FHIR IPS IG.** Canonical `http://hl7.org/fhir/uv/ips`, package
  `hl7.fhir.uv.ips`. Current release **2.0.1 (STU 2, trial use)**, built
  on **FHIR R4 (4.0.1)**. Earlier releases: 1.0.0 (2020), 1.1.0 (2022),
  2.0.0 (2025). The viewer targets 2.0.1 and tolerates 1.x documents.
- **Document shape.** An IPS is a FHIR `Bundle` with `type = document`.
  The first entry is a `Composition` (IPS Composition profile, type LOINC
  `60591-5` "Patient summary Document"). The Composition references the
  subject `Patient`, authors, optional custodian and attesters, and a
  list of `section`s. Each section has a LOINC code, a human-readable
  `text` narrative, and `entry` references to resources in the same
  Bundle.
- **Absent and unknown data.** A required section may carry no entries.
  It then carries `emptyReason`, or an entry that states the absence
  explicitly (for example an AllergyIntolerance coded "no known
  allergies", or the IPS absent/unknown codes). The viewer must show the
  difference between "none known", "not asked/unknown", and "section
  omitted" — these mean clinically different things.
- **Generation.** The IG defines the `Patient/$summary` operation
  (`OperationDefinition/summary`) for a FHIR server to generate an IPS on
  demand.
- **Related ecosystems** (informative, not requirements): the EU
  Patient Summary exchanged through MyHealth@EU; SMART Health Links,
  which can carry an IPS behind a QR code or link.

### 2.1 Composition sections (IPS 2.0.1)

Verified against `StructureDefinition-Composition-uv-ips.json` v2.0.1.
"Required" = cardinality 1..1; all others are 0..1. The IG's narrative
further names Immunizations, Results, Procedures, and Medical Devices as
recommended.

| Section (slice)            | LOINC      | Level       | Entry profiles                                                                       |
| -------------------------- | ---------- | ----------- | ------------------------------------------------------------------------------------ |
| Medication Summary         | `10160-0`  | Required    | MedicationStatement (IPS), MedicationRequest (IPS)                                   |
| Allergies and Intolerances | `48765-2`  | Required    | AllergyIntolerance (IPS)                                                             |
| Problem List               | `11450-4`  | Required    | Condition (IPS)                                                                      |
| Immunizations              | `11369-6`  | Recommended | Immunization (IPS)                                                                   |
| Results                    | `30954-2`  | Recommended | Observation lab/pathology (IPS), Observation radiology (IPS), DiagnosticReport (IPS) |
| History of Procedures      | `47519-4`  | Recommended | Procedure (IPS)                                                                      |
| Medical Devices            | `46264-8`  | Recommended | DeviceUseStatement (IPS)                                                             |
| Vital Signs                | `8716-3`   | Optional    | Observation (FHIR vitalsigns)                                                        |
| History of Past Illness    | `11348-0`  | Optional    | Condition (IPS)                                                                      |
| Functional Status          | `47420-5`  | Optional    | Condition (IPS), ClinicalImpression                                                  |
| Plan of Care               | `18776-5`  | Optional    | CarePlan, ImmunizationRecommendation                                                 |
| Social History             | `29762-2`  | Optional    | Observation tobacco use (IPS), Observation alcohol use (IPS)                         |
| History of Pregnancy       | `10162-6`  | Optional    | Observation pregnancy status (IPS), Observation pregnancy outcome (IPS)              |
| Advance Directives         | `42348-3`  | Optional    | Consent                                                                              |
| Alerts                     | `104605-1` | Optional    | Flag alert (IPS) — new in 2.0                                                        |
| Patient Story              | `81338-6`  | Optional    | narrative only — new in 2.0                                                          |

### 2.2 Published examples used as fixtures

From the IG's example set: `bundle-minimal`, `bundle-no-info-required-sections`,
`bundle-ips-all-sections`, `IPS-examples-Bundle-01`,
`IPS-examples-Bundle-with-immunization`. These are the canonical test
fixtures (§9).

## 3. Scope

### In scope (version 1)

- Load an IPS Bundle from: a local JSON or YAML file (upload or
  drag-and-drop), pasted JSON or YAML text, a URL, or one of the bundled
  example fixtures (§6.1).
- Parse and index the Bundle; resolve Composition section entry
  references (`urn:uuid:` full URLs, relative `Type/id` references, and `#id`
  of what the Composition contains).
- Render the patient header, document metadata, and every present
  section in the Composition's own order, with the three required
  sections always shown, even when empty.
- Show both the structured entries and the author's section narrative
  (`section.text`), with the narrative sanitised before display.
- Clearly render absent/unknown/empty states (§6.4).
- Theme, locale, text-size, and share controls via the Lily picker bar.
- UI in four locales — Welsh (`cy-001`), English US (`en-US`), English
  UK (`en-GB`), Simplified Chinese (`zh-CN`) — via Sveltia I18n (§4.3).
- Print-friendly output.
- Export the loaded summary as JSON, YAML, Markdown, or a one-page PDF,
  generated and downloaded entirely in the browser (§6.7).
- Fully client-side: no document leaves the browser.
- Edit the patient details (name, birth date, gender, contacts) of the open
  document, in memory only (§6.11).
- Edit an allergy, a problem or a medication statement the document has, in
  memory only (§6.12).
- A public, backendless tour (§6.8): a demonstration sign-in with a public
  key, and an in-memory stand-in for the backend service.

### Out of scope (version 1)

- Adding entries, editing other kinds of entry, choosing medical codes, or
  authoring an IPS: they need a clinical-safety review and offline
  terminology first.
- FHIR XML input (JSON and YAML only), CDA IPS input.
- Multi-page PDF layouts (only the one-page summary PDF; the full
  summary prints via the print stylesheet, §6.6).
- Full FHIR profile validation (the viewer reports structural problems;
  it is not a validator — use the HL7 FHIR Validator for that).
- Calling `$summary` on a live FHIR server (planned later, §11).
- Decoding SMART Health Links / QR codes (planned later, §11).
- Terminology server lookups; the viewer displays `coding.display` /
  `text` as supplied.
- Any storage of patient data server-side or in browser storage.

## 4. Technology

- **Svelte 5** with runes (`$state`, `$derived`, `$props`, `$bindable`,
  `$effect`); no legacy Svelte 4 syntax.
- **SvelteKit 3** (3.5), TypeScript everywhere, Vite 8. Configuration is
  passed to the `sveltekit()` plugin in `vite.config.ts` (SvelteKit 3 has
  no `svelte.config.js`); `#lib/*` subpath imports replace `$lib`, and
  `browser` comes from `$app/env`. Built with `@sveltejs/adapter-static`
  as a fully prerendered static site (`prerender = true`, `ssr = false`,
  so the Sveltia singleton only runs in the browser); deployable to
  GitHub Pages, with `BASE_PATH` for a subpath.
- **pnpm** as package manager, following the Lily convention
  (`AGENTS/sveltekit.md`). Packages are installed from the npmjs.com
  registry.
- **Node** version matching the Lily packages' `engines` field
  (currently `"node": ">=26"`).
- **Testing**: vitest + `@testing-library/svelte` +
  `@testing-library/user-event` + jsdom, vitest built-in matchers only
  (no `@testing-library/jest-dom`); Playwright + `@axe-core/playwright`
  for end-to-end and accessibility.
- **FHIR types**: `@types/fhir` (R4 types) for TypeScript models. No
  heavy FHIR client library is needed for v1.
- **Internationalisation**: `@sveltia/i18n` (Sveltia I18n, 1.5.0) with Unicode MessageFormat 2 messages (§4.3).
- **YAML**: `yaml` (eemeli/yaml, 2.x) for YAML input, YAML output, and
  the locale files. YAML 1.2 core schema only.
- **PDF**: `pdfmake` (0.3.x), lazy-loaded only when a PDF is requested.
  Chosen over `pdf-lib` (unmaintained since 2022) and `jsPDF` for its
  declarative tables and text flow. Fonts: Noto Sans (Latin, incl. Welsh
  ŵ ŷ) and, loaded only when the content has a character that lacks, Noto
  Sans SC; both self-hosted in `static/fonts/` (SIL OFL).
- **Sanitising narrative**: DOMPurify (or equivalent) with an allowlist
  matching FHIR's narrative XHTML rules.

### 4.1 Lily Design System packages (npm, `@lilydesignsystem/*`)

| Package                                     | Version (pinned) | Use                                                      |
| ------------------------------------------- | ---------------- | -------------------------------------------------------- |
| `@lilydesignsystem/svelte-headless`         | 0.26.0           | All page components, incl. the medical components (§4.2) |
| `@lilydesignsystem/svelte-picker-bar`       | 0.13.1           | Header row: pages, theme, locale, text size, share       |
| `@lilydesignsystem/svelte-record-editor`    | 0.4.0            | Edit patient details and entries (§6.11, §6.12)          |
| `@lilydesignsystem/themes`                  | 0.18.0 (dev)     | Theme stylesheets, vendored into `static/assets/themes/` |
| `@lilydesignsystem/svelte-data-grid`        | —                | Not used: see below                                      |
| `@lilydesignsystem/svelte-date-time-picker` | —                | Not needed: a birth date is typed, and may be partial    |

Decision (P5-T2): Results use `DataTable` + `ObservationView`, not
`svelte-data-grid`. Results arrive in clinical order (and grouped under
their DiagnosticReport), a sort control would separate a report's results,
and `DataTable` keeps the initial JS budget well under §7's limit.

`svelte-picker-bar` pulls in `svelte-theme-picker`, `svelte-locale-picker`,
`svelte-text-size-picker`, and `svelte-share-picker` as dependencies.
Its `labels` prop has **no English default** — the app must pass every
accessible name. Theme stylesheets are served from a `themesUrl`
(copied from the `@lilydesignsystem/themes` package into
`static/assets/themes/` by `bin/vendor-lily.mjs`, before `dev` and `build`).
The script leaves out one theme rule, `.record-editor-error-summary > p + p`,
which doubles the time to render a large document (§7); `static/assets/style.css`
spaces those paragraphs instead.

Lily components are headless: they ship semantic HTML, ARIA, and
keyboard behaviour but **no CSS**. This app owns all styling, targeting
Lily's kebab-case class hooks (e.g. `.medical-banner`, `.summary-list`),
following the pattern of `lily-design-system-svelte-sveltekit-examples`.

### 4.2 Lily component mapping

All names below are verified exports of `@lilydesignsystem/svelte-headless`
0.26.0 (plus `RecordEditor` from `@lilydesignsystem/svelte-record-editor`
0.4.0). Version 0.9.0 added medical components built for the IPS (its
healthcare pattern maps every IPS section and absent code to them); the
viewer uses them for every section. `src/lib/fhir/models.ts` maps FHIR to
their props, and every status code they receive comes with words.

| Viewer need                                     | Lily component(s)                                                                                                                                                                                                                                                               |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Skip to content                                 | `SkipLink`                                                                                                                                                                                                                                                                      |
| Page header / footer                            | `Header`, `Footer`, `PickerBar`                                                                                                                                                                                                                                                 |
| Patient identity banner                         | `MedicalBanner`, `AddressographBox`, `AgeView`                                                                                                                                                                                                                                  |
| Allergy / alert danger callouts                 | `MedicalBannerBoxForDanger` with `AllergyRecordList`, `RecordList`                                                                                                                                                                                                              |
| Advance directives callout                      | `MedicalBannerBoxForAdvice`                                                                                                                                                                                                                                                     |
| Allergies and intolerances                      | `AllergyRecordList`, `AllergyRecordListItem`                                                                                                                                                                                                                                    |
| Medication summary                              | `MedicationRecordList`, `MedicationRecordListItem`, `MedicationView`                                                                                                                                                                                                            |
| Problems, past illness, functional status       | `ProblemRecordList`, `ProblemRecordListItem`                                                                                                                                                                                                                                    |
| Immunizations                                   | `ImmunizationRecordList`, `ImmunizationRecordListItem`                                                                                                                                                                                                                          |
| History of procedures                           | `ProcedureRecordList`, `ProcedureRecordListItem`                                                                                                                                                                                                                                |
| Medical devices                                 | `DeviceRecordList`, `DeviceRecordListItem`                                                                                                                                                                                                                                      |
| Results, vital signs, social history, pregnancy | `DataTable` (+ parts) of `ObservationView`; a DiagnosticReport is a row group. A number with a numeric reference range in the same unit also gets `ObservationView`'s `meter*` picture (0.12): `aria-hidden`, never the only signal, since the value, range and flag stay words |
| Alerts, plan of care, any other section         | `RecordList`, `RecordListItem` (generic fallback)                                                                                                                                                                                                                               |
| Quantities and ages                             | `formatQuantity()`, `ageParts()` (Lily `clinical-format`)                                                                                                                                                                                                                       |
| Section table of contents                       | `ContentsNav`, `ContentsList`, `ContentsListItem`, `ContentsLink`                                                                                                                                                                                                               |
| Key–value data (document meta)                  | `SummaryList`, `SummaryListItem`                                                                                                                                                                                                                                                |
| Show codes                                      | `ToggleButton`                                                                                                                                                                                                                                                                  |
| Section narrative / raw JSON disclosure         | `Details`                                                                                                                                                                                                                                                                       |
| Unresolved entries inline                       | `WarningText`                                                                                                                                                                                                                                                                   |
| Loader input                                    | `FileUpload`, `TabBar` + `TabBarButton` + `TabPanel`, `Button`                                                                                                                                                                                                                  |
| Load errors, structural problems                | `ErrorSummary`, `Alert`                                                                                                                                                                                                                                                         |
| Busy state                                      | `Loading`                                                                                                                                                                                                                                                                       |
| Export format and paper choice                  | `RadioGroup`, `RadioInput`                                                                                                                                                                                                                                                      |

Procedures and immunizations also offer a "Show as timeline" view through
`TimelineList` and `TimelineListItem` (newest first; undated entries last, in
words).

Not used in v1: `Person`, `StatusTag`, `Tag`, `DateTimeView`,
`Card`, `TextInputWithSearch` — the medical components carry status words
and dates themselves, and tables become cards with CSS on narrow screens.

### 4.3 Internationalisation with Sveltia I18n

Lily bundles no i18n library ("internationalisation is the consumer's
concern"), so the app brings its own: **`@sveltia/i18n`** — Svelte 5
runes, a svelte-i18n-style API (`_`, `locale`, `register`, `init`,
`waitLocale`), and **Unicode MessageFormat 2 (MF2)** messages, so
plurals and selection live in the message files, not in components.

Locale files live at the **project root**, one directory per locale.
Directory names are lowercase; the registered code is the canonical
BCP 47 tag:

| Directory           | BCP 47 tag | Language                      | Notes                                                            |
| ------------------- | ---------- | ----------------------------- | ---------------------------------------------------------------- |
| `./locales/cy-001/` | `cy-001`   | Welsh (Cymraeg), world region | CLDR plurals: zero, one, two, few, many, other                   |
| `./locales/en-us/`  | `en-US`    | English, United States        | **Fallback locale**; source of truth for keys                    |
| `./locales/en-gb/`  | `en-GB`    | English, United Kingdom       | British spelling (colour, anaesthetic, paediatric, haemoglobin)  |
| `./locales/zh-cn/`  | `zh-CN`    | Chinese, Simplified, China    | CLDR plurals: other only — use literal `1` where wording differs |

Each directory holds `messages.yaml` (MF2 strings, nested keys; YAML so
multi-line `.match` messages stay readable), loaded lazily with
`register(tag, () => import('/locales/<dir>/messages.yaml?raw').then(parse))`
from `src/lib/i18n.ts`. The `yaml` package parses them.

Rules:

- Use **client-side locale detection only** (the Sveltia README warns
  its singleton is unsafe under SSR). With `adapter-static`, set the
  locale in the root `+layout.ts` `load`, guarded by `browser`, in
  priority order: `?lang=` query, stored preference, navigator.
- `init({ fallbackLocale: 'en-US' })`. Sveltia's negotiation maps e.g.
  `en-CA` → `en-US`, bare `cy` → `cy-001`, and never substitutes
  Traditional for Simplified Chinese (so `zh-TW` falls back to `en-US`).
- The `PickerBar` `locales` prop is `["cy-001", "en-US", "en-GB", "zh-CN"]`
  with endonym `localeLabels` (`Cymraeg`, `English (US)`,
  `English (UK)`, `简体中文`); its locale picker's `onChange` calls
  `locale.set(code)`. Only one party manages `<html lang dir>`:
  Sveltia does, so pass `applyDir={false}` via `localeProps`.
- `PickerBar` `messages` and every other accessible name come from `_()`.
- Dates, numbers, and quantities use Sveltia's `date()`, `time()`,
  `number()` (Intl-backed) in the active UI locale.
- **Clinical content is never translated.** Codes, displays, and
  narrative render as supplied, marked with the document's `language`
  (`lang` attribute) so screen readers pronounce them correctly. The app's
  own words among them (codes, source, edit, "Entered in error", an empty
  section's state) carry the interface's language, and so do the status words
  inside a list item (severity, criticality, status, type, category), which
  Lily takes as strings: the viewer marks their elements. A status, severity or
  forecast that is the document's own words keeps the document's language.
  Phrases that join interface words to a date or a reaction ("Since …",
  "(Severe reaction)") still carry the document's.
- **Direction** is each text's own, from its first letters (`dir="auto"`, or
  `unicode-bidi: plaintext`), never the document's as a whole: right to left
  over all of it would write "+44" as "44+" in its English and numbers. A
  direction the narrative states is kept.
- A key-parity check (in `pnpm test`) fails if any locale lacks a key
  present in `en-us`, or has a key `en-us` lacks, or a message fails to
  compile as MF2.
- Clinical UI wording in `cy-001` and `zh-cn` needs review by a fluent
  clinician before release; machine-drafted strings are marked as such
  in a `locales/<dir>/REVIEW.md` until reviewed.

## 5. Architecture

```
src/
  lib/
    fhir/            # pure TypeScript, no Svelte
      load.ts        # file/text/url → unknown JSON, with size limits
      bundle.ts      # validate Bundle(type=document), index entries by fullUrl + Type/id
      composition.ts # locate Composition, map sections by LOINC code, §6.2 checks
      sections.ts    # section registry: LOINC → key, title, level, renderer
      format.ts      # CodeableConcept, Quantity, Period, dosage, HumanName, dates
      absent.ts      # emptyReason + absent/unknown detection
      narrative.ts   # sanitise section.text.div; narrative → plain text
      parse.ts       # JSON or YAML text → plain object (format detection, limits)
      models.ts      # view models: FHIR → Lily medical component props, export fields
    service/         # pure TypeScript, no Svelte (§6.8)
      service.ts     # the backend's API as an interface; its IPS check and refusal codes
      tour-service.ts# in-memory implementation for the tour
      http-service.ts# the backend over HTTP, with a bearer token (§6.9)
      config.ts      # the build's service address (§6.10)
    tour.svelte.ts   # tour session: demo sign-in, seeding, open/delete/reset, sign-out
    remote.svelte.ts # service session: sign-in, store, list, open, delete, sign-out (§6.10)
      summary.ts     # patient identity and document metadata in words
      patient-edit.ts# the editable patient details, and a copy with them changed (§6.11)
      entry-edit.ts  # one allergy, problem or medication statement, changed in a copy (§6.12)
      edit.ts        # what both edits share: the copy, its new identity, its references
    export/          # pure TypeScript, no Svelte; each returns a Blob
      json.ts        # canonical pretty JSON of the loaded Bundle
      yaml.ts        # YAML of the loaded Bundle, lossless round trip
      markdown.ts    # human-readable clinical summary
      pdf.ts         # one-page summary via pdfmake (dynamic import)
      filename.ts    # safe, non-identifying download names
    components/      # app components built on Lily headless
      PatientBanner.svelte
      EditPatient.svelte          # the Lily record editor over the patient details (§6.11)
      EditEntry.svelte            # the same over one clinical entry (§6.12)
      DocumentMeta.svelte
      SectionView.svelte          # generic wrapper: heading, narrative, empty state
      sections/                   # EntryList (Lily record lists), ResultsTable, ObservationValue
      Loader.svelte
      ExportMenu.svelte           # format choice + options + download
    i18n.ts          # Sveltia I18n: register the four locales, init fallback
  routes/
    +layout.svelte   # SkipLink, Header with PickerBar, Footer
    +page.svelte     # loader + viewer
    examples/        # list of bundled example fixtures
locales/             # UI messages, one directory per locale (§4.3)
  cy-001/messages.yaml
  en-us/messages.yaml
  en-gb/messages.yaml
  zh-cn/messages.yaml
static/
  examples/          # IG example Bundles (JSON)
  assets/themes/     # Lily theme stylesheets
  fonts/             # Noto Sans, Noto Sans SC for PDF export (OFL)
```

Principles:

- `lib/fhir` is framework-free and fully unit-tested; components only
  format and lay out what it returns.
- A section registry keyed by LOINC code drives rendering; unknown
  sections fall back to a generic renderer (narrative + entry list), so
  documents from newer IG versions still display.
- Loaded documents live only in component state (`$state`). Nothing is
  written to `localStorage`, IndexedDB, or cookies, and nothing is sent
  to any server except an explicit user-requested URL fetch.

## 6. Functional requirements

### 6.1 Loading

- **F-LOAD-1** Accept a `.json`, `.yaml`, or `.yml` file by picker or
  drag-and-drop (`accept=".json,.yaml,.yml,application/json,application/fhir+json,application/yaml"`).
- **F-LOAD-2** Accept pasted JSON or YAML text.
- **F-LOAD-3** Accept an `https://` URL and fetch it client-side; report
  CORS or network failures in plain language. While the development server
  is running, also accept `http://` only for the literal loopback hosts
  `localhost` and `127.0.0.1`, so a local service needs no local
  certificate. Production still accepts HTTPS only. Fetch patient documents
  with the HTTP cache disabled (`cache: 'no-store'`), credentials omitted
  and no referrer. A connection lost while reading the body is a network
  failure.
- **F-LOAD-4** Offer the bundled IG example fixtures (§2.2).
- **F-LOAD-5** Reject input over a configurable size (default 10 MiB, 10,485,760 bytes),
  input that is neither valid JSON nor valid YAML, and text that is not
  UTF-8, with an
  `ErrorSummary` naming the problem and, where available, the line and
  column. For URL imports, check the advertised length before reading,
  count body bytes after HTTP decompression, and cancel the stream as
  soon as the count exceeds the limit. A response exactly at the limit
  is accepted. Reject unpaired surrogates in keys or values, including
  overwritten JSON values. Allow at most 127 simultaneously open objects
  and arrays, counting the root and empty containers. Scalars add no level.
  Apply both limits to YAML after expanding aliases.
- **F-LOAD-6 Format detection.** By file extension or MIME type first;
  for ambiguous mappings and sequences, try JSON, then YAML on a syntax
  error. A JSON document that fails the Unicode or nesting checks cannot
  retry as YAML. The detected
  format is shown ("Loaded as YAML") so a mis-detection is visible.
- **F-LOAD-7 YAML rules.** FHIR defines no official YAML format; the
  viewer treats YAML as an alternative spelling of FHIR JSON, so a YAML
  document must parse to exactly the object its JSON equivalent would.
  Parse with the YAML 1.2 **core** schema (no YAML 1.1 coercions such as
  `no` → `false` or sexagesimal numbers), `uniqueKeys: true`, a low
  `maxAliasCount` (defend against alias-expansion bombs), no custom
  tags, string mapping keys and a single document only (reject multi-document streams).
  Handle parser warnings in memory. Never log source text, including invalid mapping keys.
  Values YAML would type differently from FHIR JSON (e.g. an unquoted
  `2024-01-01` stays a string in the core schema; `.inf`, `.nan` are
  rejected) are covered by tests. Convert hexadecimal and octal integer tokens
  to exact decimal integers before exporting them or formatting results.

  A load error gives its kind and, where known, the line and column. It
  never quotes the document: a parser's message is not shown, and a fault
  in reading is not called a JSON or YAML error.

- **F-LOAD-8 Import selection.** On Home, only the latest file, paste, URL
  or bundled example selection may show a document or a loading error.
  Opening another document, closing the document or leaving Home cancels
  pending imports, including in-flight fetches.

### 6.2 Structural checks

A reference resolves to an exact `fullUrl`, then `Type/id` under the referring
resource's own base, then a `Type/id` anywhere; `#id` resolves within the
referring resource's `contained` entries. An `id` is letters, digits, `-` and
`.`, at most 64, and a `fullUrl` that does not end in `Type/id` has no base. A `/_history/{version}` must equal
`meta.versionId`, and an absolute reference only matches exactly.
Compare target `fullUrl`, `id` and `meta.versionId` as written JSON
strings. Trim only the incoming reference. For a versioned reference,
filter by version at each step. Try the literal URL first, then the
same URL without its history suffix if no literal match survives.
A tie stops the search.
Use Unicode White_Space as in §6.8. Only `Type/id` and `/Type/id`, optionally
versioned, may match by base or ID. Other paths require an exact URL match.
Contained resources resolve sibling `#id` references in their container and
inherit its base. Include missing or wrong-type report results and panel
members in the section's unresolved count. Visit each panel once when counting. When the
first of these steps that matches (or `#id`) finds more than one match, the
reference is **unresolved**, so that entry order never chooses a patient.

The viewer reports, but tolerates where it can:

- resource is not a `Bundle`, or `Bundle.type` is not `document` (error);
- first entry is not a `Composition` (error);
- missing `Composition.subject` or unresolvable Patient (error);
- a required section (§2.1) is missing (warning);
- an entry reference that does not resolve within the Bundle (warning,
  shown inline at the section);
- `meta.profile` or LOINC codes from an unknown IPS version (info).

Errors block rendering; warnings and info render in a collapsible
"Document checks" `Details` panel.

### 6.3 Rendering

- **F-VIEW-1 Patient banner.** Name, birth date and age, administrative
  gender, identifiers and any contact. Label identifiers by readable type,
  then short system name or URI. Keep a type even if the system is absent.
  Omit blank values. Apply the same order in Markdown and PDF. Render
  with `MedicalBanner`. Allergies with high criticality and active
  Alerts (Flag) surface in a danger box in the banner. Include every
  allergy and alert section. When a known section has only historical or
  filtered entries, say that the section lists no active entries. Never say
  that while an entry is unresolved: say beside the section's list how many
  entries could not be found (§6.2). Name an entry of another type, such as
  a Condition, there too. Group only Observations actually included in
  a DiagnosticReport. An invalid result link cannot hide another entry.
  For patient and author names, use the first readable official name, then
  usual, then any other current use, then old or maiden. Display nonblank
  name text as supplied, trimming outer whitespace. When constructing a
  name from parts, require a given or family name and include any prefix
  and suffix. Apply the same selection to listings and display exports.
  Preserve the precision of partial birth dates. Display an invalid birth
  date as supplied in the banner and exports. Derive age only from a valid,
  complete birth date for a living patient whose birth date has passed or is today.
- **F-VIEW-2 Document metadata.** Composition title, date, author(s),
  custodian, attester(s), confidentiality, language, IPS version inferred
  from `meta.profile`. Prefer a resolved author's name to the display on
  the reference. Fall back to the display if that name is unavailable.
- **F-VIEW-3 Section order.** A section's code is its first LOINC coding
  that is in the registry (§2.1); otherwise its first LOINC coding, then a
  bare one. Sections render in Composition order; the
  table of contents mirrors it. Required sections render even if absent,
  labelled "Section missing from document".
- **F-VIEW-4 Per-section renderers.** At minimum:
  - Medications: medication (code/text or referenced Medication), status,
    dosage text/timing/route, effective period. A nonblank inline display,
    text or code takes precedence over a competing reference. Otherwise
    use the referenced Medication, then the reference display. Use the same
    choice for absence, export and editing. Show the target's strength and
    form only when the target supplies the medication details. Ignore
    malformed dosage list items and non-string instructions or event codes
    while showing the readable instructions. Word each dosage separately, in
    order, from its text (with a different patient instruction after it) or
    else its structured parts (a period with no stated frequency is once in it,
    as FHIR says; a frequency of 1 is "1 time", not "1 times"), and never mix parts of two dosages. Where a
    dosage without text says something the viewer does not word (a maximum,
    days or times of day, a rate, event dates and so on), say that part of
    it is not shown.
  - Allergies: use the first readable reaction substance when the code supplies
    no name. Keep an unnamed high-criticality allergy in the banner and exports
    with the localized "Not stated" label. Report malformed reaction,
    manifestation and category lists beside the readable allergy details.
    Show type, category, criticality, clinical and
    verification status, reactions (manifestation, severity), onset. A substance
    a reaction names that is not the entry's name is shown too, labelled
    "Reaction substance", with what it caused ("Amoxicillin (Hives)"), on
    screen, in the banner, in Markdown and in PDF. Where the
    reactions' severities differ, each is written with its own manifestations
    ("Hives (Severe reaction); Itch (Mild reaction)") and no single severity stands for the entry.
  - Problems / Past illness: condition, clinical and verification status,
    severity, onset, abatement. For condition and allergy onset and condition
    abatement, keep the supplied date, both period bounds when present, age,
    range or text. Preserve the precision and offset of timestamps and every
    digit and unit of ages and range bounds. Indicate open bounds. Label
    onset and abatement separately on screen, in Markdown and in PDF.
    Never turn an age or free text into a calendar date. With no clinical
    status, a supplied end prevents the active default. Keep explicit statuses.
  - Immunizations: vaccine, date, dose number, status, lot, performer.
  - Results: observation name, value + unit, reference range,
    interpretations and effective date. Show all readable interpretations in
    order beside their observation or component, including text without a
    code, normal results and panels without a top-level value. Keep the
    existing protection for withheld and withdrawn values: a reason for a
    missing value is said after a status that is not final, never instead of
    it. Say that sampled data could not be shown. Only the standard
    interpretation system or a bare code selects a translated flag. Use
    a flag attribute only for a single interpretation. Show each reference
    range with its type, groups and age bounds when supplied. Draw a meter
    only for one eligible range. DiagnosticReports show the conclusion
    (or the first readable conclusionCode when absent or blank) with their results,
    and nested `hasMember` observation panels render at every depth.
  - Procedures, Devices, Vital signs, Social history, Pregnancy, Plan of
    care, Functional status, Advance directives, Alerts, Patient story.
    A procedure's time may be a date, period, text, age or range of ages.
  - Each care plan activity is named with its status, including one given
    by reference. Say how many activities could not be shown, and when a
    referenced one could not be read.
  - A family member history names the relationship, its status and each
    condition. An immunization recommendation names contraindicated vaccines.
  - **Orders not to.** A resource or care plan activity with
    `doNotPerform: true` says "Do not give" (a medicine) or "Do not do"
    wherever it is shown: screen, banner, timeline, Markdown and PDF. It is
    never counted as a current medicine.
  - **Malformed codings.** A `coding` that is not a list of codings never
    stops the document opening. The entry says that part of it could not be
    read; one left with no name is named as a record that could not be shown
    (an allergy stays an allergy, "Not stated").
  - For each consent provision show the explicit decision, actions, codes
    and period. Number nested exceptions in document order and leave absent
    decisions unspecified. The record status never implies permission.
    Pair each immunization forecast status with its own vaccine names or
    target disease. A criterion date from one forecast cannot date the others.
    Preserve these details and the results above in Markdown and PDF.
  - Unknown section: generic renderer.
- **F-VIEW-5 Narrative.** Each section offers the author's narrative in a
  `Details` disclosure, sanitised; when a section has narrative but no
  structured entries, the narrative is shown open.
- **F-VIEW-6 Raw data.** Each entry can reveal its source JSON in a
  `Details` disclosure (a debugging aid for implementers).
- **F-VIEW-7 Codes.** Display prefers `coding.display`, then
  `CodeableConcept.text`, then `system|code`. A toggle reveals code
  systems and codes (SNOMED CT, LOINC, ATC, etc.). `clinicalStatus`,
  `verificationStatus` and `dataAbsentReason` select from their standard HL7
  code system (or a bare coding without `system`), never from another
  `system`.
- For nested observations show the patient assertion and reference range
  beside the member and include both in Markdown and PDF with exact digits.
  Report malformed input at the entry. Unexpected reader errors propagate
  to the viewer error boundary.
  Display timestamps on the day and at the clock time supplied, with the
  numeric offset or UTC. For valueDateTime and valuePeriod results,
  localize the calendar date and keep the complete written clock time
  and offset, including fractional seconds. Keep valueTime as written.
  Show each supplied period bound and distinguish an end alone from a
  start alone. A missing quantity number with a primitive
  `data-absent-reason` shows that reason instead of the unit alone. Its
  components remain visible in both human-readable exports.
- **F-VIEW-8 Laboratory result precision.** Always keep laboratory result
  precision and always display the full precision. An Observation's value,
  integer, range, ratio, components and reference range show every digit the
  document wrote (`4.00` is never `4`, and a long decimal is never shortened),
  with the locale's grouping and decimal sign; a number written with an
  exponent is shown as written, even outside the finite JavaScript range.
  A unit without a number never hides a stated absence reason. This holds on screen, in an entry's source,
  Markdown, PDF and both data exports, for documents from a file, pasted
  text, a web address, the tour or the service (`src/lib/fhir/decimals.ts`).
  A comparison, a meter or a calculation may read the number; what a person
  reads is the written one. Medication doses are different: they keep the
  medication-safety rule (no trailing zero, so `1.0 mg` is never misread as
  `10 mg`; always a leading zero).

### 6.4 Absent, unknown, and empty data

Three states must be visually and textually distinct:

1. **None known** — explicit negation (e.g. "no known allergies" code).
2. **Unknown / not recorded** — `emptyReason`, or IPS absent/unknown codes.
3. **Section omitted** — the Composition has no such section.

Each state uses words, not colour alone, and shows the `emptyReason`
display text when present.

Implementation: the viewer uses the five statuses of the Lily record lists,
which split state 2 in two, as the Lily healthcare pattern recommends
(`src/lib/fhir/absent.ts`):

A scoped statement of absence ("No known food allergy") beside other entries is
kept, in the document's words, wherever the section's entries are shown: the
section, the patient banner, Markdown and the one-page PDF.

| Lily status    | From                                                                       | Words (en-US)                    |
| -------------- | -------------------------------------------------------------------------- | -------------------------------- |
| `known`        | resolved clinical entries                                                  | (the entries)                    |
| `none-known`   | `emptyReason` `nilknown`; IPS `no-known-…`; SNOMED CT "no known …" codes   | None known                       |
| `not-recorded` | `emptyReason` `notasked`, `notstarted`; IPS `no-…-info`; no entries at all | Not recorded                     |
| `unavailable`  | `emptyReason` `unavailable`, `withheld`, `closed`; unresolvable entries    | Information unavailable — reason |
| `omitted`      | a required section missing from the Composition                            | Section missing from document    |

An `emptyReason` code counts only from
`http://terminology.hl7.org/CodeSystem/list-empty-reason`, wherever it sits
among the codings. A reason with no such coding is `unavailable`, worded with
the document's own text or display, and never "None known".

A section that takes entries but has only a narrative reads "No
structured entries. See the narrative from the document.", with the
narrative open. Omitted required sections are listed after the
Composition's own sections, in registry order, and the banner's danger box
says the allergies section is missing.

### 6.5 Header controls (PickerBar)

- Theme, language, text size, and share, via
  `@lilydesignsystem/svelte-picker-bar` with app-supplied `messages`.
- Share must **not** share patient data. It shares the app URL only; a
  loaded document is never encoded into the URL.
- Preference persistence (theme, locale, text size) via each picker's
  `storageKey` is allowed; these are not patient data.

### 6.6 Print

A print stylesheet renders the full summary, expands narrative, hides
controls, and prints the patient name and date of birth on every page
header.

### 6.7 Export

An **Export** control (`ExportMenu.svelte`) appears once a document is
loaded. The person chooses a format, adjusts that format's options, and
downloads. Everything is generated in the browser; nothing is uploaded.

| Format   | Content                                                       | MIME type               | Extension |
| -------- | ------------------------------------------------------------- | ----------------------- | --------- |
| JSON     | The loaded Bundle, unchanged, pretty-printed (2-space indent) | `application/fhir+json` | `.json`   |
| YAML     | The same Bundle as YAML                                       | `application/yaml`      | `.yaml`   |
| Markdown | Human-readable clinical summary                               | `text/markdown`         | `.md`     |
| PDF      | One-page clinical summary                                     | `application/pdf`       | `.pdf`    |

Validate the original first entry before preparing the display. Ignore
stray null items only in known repeating fields on a display copy. Keep
the original arrays intact for data exports, including unknown fields.
Preserve source number tokens even without JSON reviver source support.

**F-EXP-1 Data exports (JSON, YAML).** Export the Bundle exactly as
loaded, or as edited here (F-EDIT-3, F-ENTRY-3) — same resources, same field values; key order preserved. They
are data conversions, not summaries, so a JSON→YAML→JSON round trip must
equal the original. YAML output quotes any string that YAML would
otherwise read as another type. A YAML file starts with a comment
naming the source and noting that YAML is not an official FHIR format.
A number keeps the digits it was written with (`1.2300`,
`0.12345678901234567890`) in both exports, whether loaded from JSON, YAML or
the service or the public tour, and when uploaded or saved to the service.
What the on-screen view, Markdown and PDF write is F-VIEW-8.

**F-EXP-2 Markdown.** GitHub-flavoured Markdown:

- `#` title, then patient identity block, then document metadata;
- an `##` heading per section in Composition order, entries as tables
  (or lists for single-column data), absent states in words (§6.4);
- the three required sections always present;
- include narrative as plain text for sections without entry references,
  even alongside an `emptyReason`. For other sections, include narrative
  only when requested. Never embed narrative HTML.
- optionally include codes after each display as `system|code` (default off);
- clinical text escaped so `|`, `*`, `_`, `#`, `<`, and backticks cannot
  break the table or inject HTML, and no URL in it becomes a link;
- passes markdownlint's default rules except line length (checked in
  `export.test.ts`);
- footer: generated-at timestamp, source Composition identifier and
  date, IPS version, and the "not a medical device" notice.

UI labels (headings, column names, absent-state wording) use the active
UI locale; clinical content is as supplied.

Markdown and PDF include the Composition status when present, even when
entered in error. Markdown flattens CR, LF and CRLF in table cells. PDF
prints the unresolved count under each affected heading, even when fitting
has removed other rows.

Both add the title the document gave a section to its heading when it says
something other than the registry's title (ignoring case). Narrative as
plain text writes a superscript with `^` (`10^9/L`), except an ordinal
or a mark, so an exponent never joins its number.

**F-EXP-3 One-page PDF.** A single-page clinical summary for handing
over or printing:

- Paper size: US Letter for `en-US`, A4 otherwise; person can override.
- Layout: header band with patient name, birth date and age, gender,
  and primary identifier (official, then usual, then another; one that is
  old or ended only when there is no other, and said to be old); a danger box with **alerts and allergies**
  (substance, criticality, reaction, reaction substance), with the same words as the banner for
  entries that are unresolved or of another type (F-VIEW-1), and the
  narrative of a section that has no entries, and how many of the section's
  entries are left out as not active (inactive, resolved, refuted or
  entered in error); then sections in clinical
  priority order: active medications, active problems, immunizations,
  recent results, procedures, devices, advance directives, then the
  rest. Footer: generated-at, source document date, IPS version,
  "not a medical device", and "page 1 of 1".
- A report and its results stay together, ordered by the report's date (or
  else its latest result's). Each result of a report that was cancelled or
  entered in error says so on its own line.
- Print the plain text of every section with no entry references, including
  Patient Story and sections with an `emptyReason`. Keep alert and allergy
  narratives in the danger box. A body narrative can only be omitted in
  full, with the section notice and the name in the omissions list.
- **Fitting to one page.** Lay out, measure page count (via pdfmake's
  `footer(currentPage, pageCount)` callback), and repeat, in order:
  reduce font size down to a floor of 8 pt; then trim the lowest-
  priority sections to their most recent items with an explicit
  "+N more not shown" line; then replace whole low-priority sections with
  "Section present — not shown on this one-page summary". Every trimmed
  or omitted section is listed in a "Not shown on this page" line.
  Apply each limit to the individual Composition section, including when
  several sections have the same code. After the first layout overflows,
  measure mandatory content alone at 8 pt. When that exceeds a page, skip
  intermediate layouts and render the final plan with all omission notices.
- **Must-show content is never trimmed**: patient identity, alerts,
  allergies and intolerances, current medications with their dosage, and
  orders not to give or do something,
  across all sections, including Plan of Care. MedicationStatement and
  MedicationRequest are current when active, intended, on-hold or draft. If must-show
  content alone cannot fit on one page at 8 pt, the export still
  includes all of it on a second page, with "CONTINUED — this summary
  exceeds one page" on both pages, and the export UI warns before
  download.
- Fonts: each run of text takes the first font that draws it, Noto Sans
  and then Noto Sans SC, read from the fonts' own character maps; Noto Sans
  SC loads only if Noto Sans lacks a character of the content. Neither
  can draw ≤, ≥ or ≈, so the PDF writes `<=`, `>=` and `~`.
- **Characters neither font draws** (Arabic, Hebrew, Devanagari, Thai and
  Hangul among them) print as empty boxes. A page with any says so above the
  danger box, and the export UI warns before download.
- Text gets the PDF document language (`lang`) of the UI locale; PDF metadata
  title is the non-identifying filename (see F-EXP-5), not the patient name.
- Accessibility: the PDF is a convenience copy, not the accessible
  primary format; the Markdown and HTML views remain the accessible
  routes. Tagged PDF is a later goal (§11).

**F-EXP-4 Export UI.** Built from Lily components: a radio group of the
four formats, per-format options in a `Details` panel, and a download
button. Generating a PDF shows `Loading`; errors show in an `Alert`.
Keyboard operable; the result is announced ("Downloaded
international-patient-summary-2026-09-30.pdf").

**F-EXP-5 Filenames.** `international-patient-summary-{composition-date}.{ext}`
by default. Filenames never contain the patient's name or identifiers,
because download folders and browser history are often visible on
shared clinical workstations.

**F-EXP-6 Privacy.** Downloads use `Blob` + `URL.createObjectURL`,
revoked immediately after the click. No export makes a network
request, except fetching the app's own self-hosted font files on first
PDF use.

### 6.8 Public tour (backendless)

A guided walkthrough at `/tour/`, linked from the header, that shows how the
viewer will work with the backend service, without needing it.

- **F-TOUR-1 Sign-in.** A sign-in form with Lily `Form`, `Field` and
  `PasswordInput` for one access key, as the service page has (F-SIGN-1),
  filled in with the public tour key `example`. Only that key is accepted
  (spaces around it ignored); anything else shows an inline error. The check
  is a demonstration, not security, and the page says so.
- **F-TOUR-2 Backendless.** `TourService` implements `IpsService`, the
  backend's API (`create`, `read`, `remove`, and `list`, the backend's
  `GET /fhir/Bundle`, its S-API-7), entirely in memory. It mirrors the backend's contract:
  server-issued hyphenated v4 UUIDs written into `Bundle.id` in lowercase.
  Read and delete accept either case (S-API-5). Use the backend's structural
  IPS check with its five refusal codes and JSON pointers (`not_a_bundle`,
  `not_a_document`, `no_composition`, `not_a_patient_summary`,
  `no_subject`); `404` for an unknown or malformed id; deep copies in and
  out. On create, the supplied JSON text takes precedence over the
  object. Apply F-LOAD-5 and reject NUL in decoded keys and values before
  the IPS check (service S-API-1). Enforce 10 MiB both on input and after
  assigning the id. The backend's `401` (its S-AUTH-1) has no counterpart: the tour has
  one owner, who may do everything. Signing in seeds it with the five bundled examples (§2.2), fetched
  from the app's own origin. No other request is made.
- **F-TOUR-3 Steps.** A Lily `StepList` shows three steps (Sign in, Your
  summaries, View a summary) with words for each status; a Lily `Tour`
  (non-modal, closed with Escape or "Hide the guide", reopened with "Show
  the guide") explains the current step as "Name (step n of 3)".
- **F-TOUR-4 Summaries.** A Lily `DocumentList` of stored documents, newest
  first, each with the subject's name (none when the subject reference is
  ambiguous, §6.2). Ignore surrounding reference whitespace and require
  exact URL matches except for the local forms in §6.2. A versioned
  reference names only that `meta.versionId`, as the
  service's list does. Follow §6.2 for version matching and target string
  types before applying the F-HTTP-3 byte limits to the tour's list.
  If a version is too long to appear in the list, a reference requiring it
  cannot supply the name. An unversioned reference can still supply it.
  What finds the patient is limited too (service S-API-7): a subject reference
  over 4,096 UTF-8 bytes, as written, names no one, and a patient's `fullUrl`
  over 4,096 bytes counts as absent, so that their id alone must then find
  them. The same `listingOf` reads the service's list, so this holds there too.
  Opening a document retains all fields. Show the Composition title and date, and
  Open and Delete buttons whose accessible names include the document.
  "Reset the tour" restores the five examples.
- **F-TOUR-5 Viewing.** Open shows the ordinary viewer (§6.3–§6.7) with
  source "service"; "Back to your summaries" and the viewer's own close
  button return to the list.
- **F-TOUR-6 Privacy.** The session (store, open document) lives
  only in memory, like the viewer's (§5). Sign-out or reload ends it.
  On sign-out or reset, stop requesting further examples from the previous
  session. Ignore late documents, lists and failures from that session.
  Nothing is written to localStorage, sessionStorage, IndexedDB or cookies,
  apart from the picker preferences.

### 6.9 Backend service client

`HttpService` (`src/lib/service/http-service.ts`) implements `IpsService`
against the backend (its spec §4). It is the client half of "Save to service"
and "Open from service"; §6.10 supplies the key.

- **F-HTTP-1 Requests.** Each call goes to the configured service root
  (`https://`, or loopback `http://`: the service listens only on the person's
  own computer),
  with `Authorization: Bearer` and the access key, `cache: no-store`,
  `credentials: omit` and `redirect: error`. A body is
  `application/fhir+json`. Require a hyphenated v4 UUID (8-4-4-4-12,
  either case, variant nibble `8`, `9`, `a` or `b`, service S-API-5).
  Other ids return `404` without any request.
- **F-HTTP-2 Problems.** A failed answer becomes a `ServiceError` with the
  status and the problem's `code` and `errors[0].pointer` (the backend's
  RFC 9457 problems), `http_error` when the body is not a problem, and status
  `0` with `unreachable` when the request itself fails. Decode full
  documents from create and read as strict UTF-8 JSON under F-LOAD-5.
  Invalid documents or missing string ids give `502` with `not_a_bundle`.
  A read timeout returns `408`. A write timeout (`504`) leaves the outcome
  uncertain. Refresh the list once without repeating the write. Tell the
  reader to check before retrying even when that refresh fails. An expired
  key still ends the session.
- **F-HTTP-3 Listing.** `list()` asks for pages of 100 and follows each
  `next` link, at most 100 pages, and never one that leaves the service
  root. Each entry, the backend's SUBSETTED document (its S-API-7), is read
  by the same `listingOf` as the tour's, so both list the same title, date
  and patient name. The service can omit oversized list fields (S-API-7).
  The byte limits are 4,096 for the title, 64 each for the date and version
  id, 8,192 for the name array as PostgreSQL `jsonb` text, 4,096 each for the
  subject reference and the patient's `fullUrl`, and 64 for the patient id.
  Opening the document still retrieves the full values.
  The service page labels a list with a remaining next link at the cap
  as partial. Callers requiring a complete list receive `incomplete_list`.
  The subject check and resolver use Unicode White_Space, including U+0085
  and excluding U+FEFF, in agreement with service S-API-2 and S-API-7.
- **F-HTTP-4 Privacy.** Documents and the key are held in memory only (§5);
  nothing is sent anywhere but the service root.

### 6.10 Signing in to the service

A page at `/service/` takes the access key of the person's own service and
uses `HttpService` (§6.9) with it. The header links to it only in a build that
has a service.

- **F-SIGN-1 Sign-in.** One password field for the access key (service
  S-AUTH-2). Text that is not shaped like a key is refused without sending
  anything; otherwise the key is kept only if the service accepts it for
  listing. A refused key says so (`badKey`). Attempting sign-in keeps any
  document already open from Home, so a person can open a document first and
  sign in afterward to save it. The field is emptied once signed
  in. A password manager may keep the key; the viewer does not.
- **F-SIGN-3 The key.** Held in memory only, spaces around it ignored, and
  sent only to the service root. A `401` from the service (the key was
  replaced or revoked) ends the session, says so, and asks for the current
  key. Signing out forgets the key, the list and the open document.
- **F-SIGN-4 Configuration.** `VITE_IPS_SERVICE_URL`, fixed at build time.
  The development server falls back to the service's local default
  (`http://localhost:1241`); a production build without it says it is not
  connected to a service. When it names a loopback `http` address, the
  build's Content-Security-Policy allows that one origin to be connected to.
- **F-SIGN-5 Pages.** Signed in: "Store a summary" (a JSON or YAML file,
  read as F-LOAD-1, checked by the service), the stored summaries newest
  first (as F-TOUR-4) with Open and Delete, and Refresh. Delete asks again,
  naming the summary, and keeps keyboard focus in its place. Open shows the
  ordinary viewer with source "service", and "Back to the stored summaries".
  A stored summary the viewer cannot show (the service checks less than
  §6.2) is explained on this page with the same error summary as a load, and
  nowhere else; a document open on Home stays, with its edits. An answer that
  arrives after another document was opened, edited or closed is dropped.
  Apply a confirmed creation or deletion immediately. If refreshing the list
  then fails, confirm the change and direct the user to Refresh. A rejected
  key still ends the session.
- **F-SIGN-7 Save to service.** While the tab is signed in, the viewer
  offers "Save to service" for a document it did not open from the service;
  it stores the document as loaded and confirms "Saved to the service." Once
  it is edited (§6.11, §6.12), a document from the service is
  offered too, as "Save a copy to the service": a new summary, the stored one
  unchanged. The
  confirmation, or the reason it failed, shows only beside that document,
  never beside another, and never an error from the service page. The
  service page shows the viewer only for a document it opened itself. The
  session is the same one, kept in memory across navigation within the app.
  Save feedback may identify the open document only weakly. Closing or
  replacing it releases its data even if a save subsequently finishes.
- **F-SIGN-6 Privacy.** Nothing about the session outlives a page load: no
  key, document or name is written to storage or cookies, and a reload signs
  out. Requests go only to the service root.

### 6.11 Editing the patient details

The person keeps their own summaries, so they may correct who the summary is
about. Clinical entries are §6.12.

- **F-EDIT-1 What.** "Edit patient details", under the banner, opens the Lily
  record editor in a modal dialog with: the given and family names of the name
  the banner shows (one name field when the document has it only as text, or
  when that text says more than the parts do),
  birth date, gender, and each of the patient's own contacts, with an empty
  phone or email when there is none. Identifiers, addresses, other names and
  contact persons are not edited.
- **F-EDIT-2 Checks.** A birth date is a real `YYYY-MM-DD`, `YYYY-MM` or
  `YYYY`, not in the future. A name or birth date may be corrected but not
  removed. An email has an `@`. Each error is linked to its field, and the
  first takes focus. Only a changed value is checked or written, so an odd
  value in the document never blocks another correction.
- **F-EDIT-3 The result.** Done shows a copy; the loaded document is not
  altered. Everything else keeps its value, order and written digits
  (F-VIEW-8). With a changed name, its old whole-name `text` goes (or, when the text was
  edited, the parts it said), and references that display the patient's name show the new one.
  Resolve each display under its own entry's base (§6.2). An ambiguous
  reference or one belonging to another patient stays untouched.
- **F-EDIT-4 No longer the issued document.** The copy gets a new
  `Bundle.identifier` (a `urn:uuid:`) and `timestamp` where it had them, and loses
  `Bundle.signature` and `Patient.text`, the generated text that repeats the old
  details. Section narratives are the authors' and stay, so they may show the
  old details; the dialog says all this.
- **F-EDIT-5 Said in words.** The viewer (and its printout) says it was edited
  here and not by the document's authors; Markdown and the PDF say they were
  edited after the document was issued. JSON and YAML have no such mark beyond
  F-EDIT-4, so the notice is gone when such a copy is opened again.
- **F-EDIT-6 Privacy.** The copy lives in memory like any document (§5) until
  exported or saved (F-SIGN-7); closing the document or the tab loses it. The
  fields ask the browser for no form history and no spelling service.

### 6.12 Editing a clinical entry

The owner decided this on 2026-12-19, before any clinical-safety review. **No
clinician has reviewed it**; the hazards below are the project's own assessment.

- **F-ENTRY-1 What.** "Edit" on an AllergyIntolerance, Condition or
  MedicationStatement the viewer has open. An allergy: substance, criticality,
  statuses, onset, and its reaction and severity when it has at most one
  reaction. A condition: name, statuses, onset, date resolved. A medicine: name,
  dosage, status, dates. A part is left out when one field cannot say it whole:
  an onset that is not a date, a reaction with a description, or a dosage with
  anything the viewer does not show. This includes text or instructions
  beside a structured amount, text beside a route, timing or as-needed flag, incomplete repeat intervals and event timing
  alongside frequency. Only plain text concepts can be replaced inside a
  dosage or reaction. Dose quantities and range limits must consist of a number
  and optional unit. Preserve codings, hidden text and extensions by omitting
  incomplete fields and ignoring direct patches to them. Keep a dosage
  or reaction out of the editor when its list, sub-object, unit, severity
  or PRN flag is malformed, or when instructions or event codes have the
  wrong type.
  The substance field starts with the name shown under F-VIEW-4. If a
  reaction alone supplies the name, keep its reaction and severity fields
  out of the form and ignore patches to them. Otherwise clearing the
  reaction could erase the substance. Apply the same protection to malformed
  reaction and manifestation lists. An explicit rename still follows F-ENTRY-3.
  A prescription (MedicationRequest) is its prescriber's order and is not
  edited, nor is an entry with a `modifierExtension`. Entries are not added or
  deleted: one made in error is marked "Entered in error".
- **F-ENTRY-2 Checks.** A name may be corrected, not removed. Dates are real; an
  onset or date resolved is not in the future, and no end is before its start.
  A date the person did not change, such as one with a time of day, never blocks
  another correction. A hidden abatement such as a period precludes
  active, recurrence and relapse in the editor and in direct patches.
  An active condition has no date resolved, an entry in error has no clinical
  status, and one that stops being in error needs one (FHIR con-4, con-5,
  ait-1, ait-2). Nothing checks that a change is medically right, and the dialog
  says so first.
- **F-ENTRY-3 The result.** As F-EDIT-3, F-EDIT-4 and F-EDIT-6, for the entry. A
  cleared reaction that names a substance keeps the substance, with its
  manifestation marked unknown: the edit is of the reaction's words. A
  new name is text alone: the old code goes, with a reaction's old substance, or
  the old Medication unless something else uses it. Only a Medication can
  supply its name or be removed. A reference to a different type keeps its
  target intact and uses the reference display. An edited dosage is text
  alone. The entry's `asserter` or `informationSource` goes, as they did not say
  this; its `recorder` stays.
- **F-ENTRY-4 Marked for good.** The entry gets the security label `PATAST`
  ("patient asserted", v3-ObservationValue). The viewer (its banner, lists, results and
  timeline), Markdown and PDF say "Stated by the patient" of any entry with it, in any
  document, including whole-section and scoped statements of absence, so the mark
  outlives an export. A carer's edit on the patient's behalf carries it too.
- **F-ENTRY-5 Noted in the section.** A dated note first in the section's text
  says what changed, from what and to what, in the language of the screen; the
  authors' words after it stay, however that text begins. A reader that shows only that text shows both.

| Hazard                                                  | Control                                                         | Left                                                    |
| ------------------------------------------------------- | --------------------------------------------------------------- | ------------------------------------------------------- |
| A wrong edit is taken for a clinician's record          | F-ENTRY-4, F-ENTRY-5, no asserter, no signature                 | A reader that ignores labels and section text           |
| An allergy stops being warned of                        | The status fields say it leaves the banner and PDF; the note    | The person may still do it                              |
| A renamed entry keeps the old code, or the old strength | Both are removed                                                | Without a code, another system may not match an allergy |
| A clinician's "Confirmed" stays on changed words        | The field says to choose it only if a clinician confirmed them  | The person may leave it                                 |
| A new dose sits beside an old structured one            | The whole dosage is replaced, and only when all of it was shown | The viewer cannot judge the dose                        |
| The section's text still says the old fact              | The note comes first and says both                              | The old words remain below it                           |
| The summary differs from the clinician's own record     | The original is not altered; the copy has its own identifier    | The person must tell their clinician                    |

## 7. Non-functional requirements

- **Accessibility**: WCAG 2.2 AA required, AAA targeted (matching Lily).
  Skip link first; landmarks (`header`, `nav`, `main`, `footer`); one
  `h1`, sections as `h2`; full keyboard operation; colour never the only
  signal (criticality, status, absent states); zero axe-core violations
  on every route and every fixture.
- **Page titles**: every page sets its own title, however it is reached, since
  the browser tab shows it and a screen reader announces it. No title names
  the patient.
- **Internationalisation**: every UI string in `./locales/*/messages.yaml`
  via Sveltia I18n (§4.3), in `cy-001`, `en-US`, `en-GB`, `zh-CN`; no
  hard-coded UI text in components. Clinical content is shown in the
  document's language as supplied. Layout must not break with longer
  Welsh strings or CJK text.
- **Privacy and security**: client-side only; no analytics; strict
  Content-Security-Policy; narrative XHTML sanitised; no `{@html}` of
  unsanitised input; URL loader fetches `https:` except for explicit literal
  loopback HTTP while the development server is running.
- **Performance**: renders `bundle-ips-all-sections` in under 200 ms on
  a mid-range laptop (the browser check uses the median of three runs to
  exclude one-off scheduler noise); initial JS budget 250 KB gzipped for v1, excluding
  the lazy-loaded PDF chunk and fonts. PDF generation for
  `bundle-ips-all-sections` completes in under 3 s.
- **Responsive**: usable from 320 px width; tables collapse to cards on
  narrow viewports.
- **Robustness**: never crash on unexpected shapes. A null in a list is
  skipped; an entry that cannot be read is named, in its place, as one that
  could not be shown; and if the document itself cannot be shown, the page says
  so and offers another. Unknown fields are
  ignored, unknown sections use the generic renderer. An entry listed twice
  is shown twice.

## 8. Safety notes

This is a viewing tool, not a medical device, and must say so in the
footer and README. It must never silently drop data: anything it cannot
render structurally is still reachable via narrative or raw JSON.
Allergy criticality and alerts must never be hidden behind a collapsed
control. Exports follow the same rule: the Markdown export includes
every section, and the one-page PDF never trims must-show content and
always states what it left out (F-EXP-3). JSON and YAML exports are
lossless.

## 9. Testing

- **Unit (vitest)**: every function in `lib/fhir` against the five IG
  fixtures plus hand-made edge cases (unresolvable reference,
  non-document Bundle, empty required sections, unknown section code,
  1.x document, hostile narrative XHTML).
- **Component (vitest + Testing Library)**: each section renderer, the
  banner, the three absent states, the loader error paths.
- **Coverage**: `pnpm run test:coverage` measures every TypeScript and Svelte
  source under `src/lib` (excluding tests, declarations and test helpers) and
  fails below 100% line coverage (99% of statements and functions, 95% of
  branches).
- **Parsing**: YAML and JSON forms of every fixture parse to deep-equal
  objects; YAML edge cases (`no`, `on`, `0123`, `1.10`, dates, `.inf`,
  duplicate keys, aliases bomb, multi-document stream).
- **Export**: JSON and YAML round trips deep-equal the source for every
  fixture; Markdown snapshot per fixture per locale, plus an injection
  fixture (pipes, backticks, `<script>` in clinical text); PDF: page
  count is 1 for every IG fixture, must-show text present (checked by
  extracting text with `pdfjs-dist` in tests), "Not shown on this page"
  line lists exactly the trimmed sections, CJK font embedded only when
  needed.
- **i18n**: key parity and MF2 compile check across the four locales;
  plural rendering for Welsh counts 0, 1, 2, 3, 6, 7.
- **Editing**: `src/lib/fhir/patient-edit.test.ts` (only the edit changes, digits
  kept, F-EDIT-3 and -4), `src/lib/components/EditPatient.test.ts`, and
  `e2e/edit.spec.ts` (focus, export, print, nothing sent or stored, axe).
  For entries (§6.12), `entry-edit.test.ts`, `EditEntry.test.ts` and
  `e2e/edit-entry.spec.ts`.
- **Sign-in**: `src/lib/remote.test.ts` and `src/lib/service/config.test.ts`
  (F-SIGN-1…6) and `e2e/service.spec.ts` (the whole flow against a stand-in
  service: nothing stored, no request elsewhere, a refused key, axe).
- **Against the real service**: `pnpm run test:e2e:service`
  (`e2e-service/`, with `IPS_E2E_DB_URL` naming a throwaway Postgres database,
  whose access key it replaces) starts the backend from its sibling folder and
  holds the two to each other: CORS, the access key (made, refused, replaced),
  store, list, open with the written digits, and delete. Nothing is stood in
  for.
- **Service client**: `src/lib/service/http-service.test.ts` holds
  `HttpService` to F-HTTP-1…4 against a fake of the backend's HTTP API.
- **Tour**: `src/lib/service/service.test.ts` holds the service to the
  backend's contract (check order, codes, pointers, ids, 404s, copies);
  `src/lib/tour.test.ts` covers sign-in, seeding, open, delete and sign-out;
  `e2e/tour.spec.ts` walks the tour, asserts no request leaves the origin
  and nothing is stored, and runs axe in Welsh and Chinese.
- **End-to-end (Playwright)**: load each fixture by each loader path;
  switch through all four locales and assert `<html lang>` updates;
  keyboard-only navigation; print media emulation; axe-core sweep of
  every route × every fixture × light and dark themes.

## 10. Acceptance criteria for version 1

1. All five IG example Bundles load and render every section they
   contain, with no console errors.
2. The three required sections are always visible, with correct
   absent/unknown/omitted wording on `bundle-no-info-required-sections`.
3. `pnpm test` and `pnpm run test:e2e` pass; axe reports zero violations.
4. `pnpm run build` produces a static site that works offline once loaded.
5. No patient data leaves the browser (verified by an e2e test that
   asserts no network requests after loading a local file and exporting
   in all four formats, other than same-origin font files).
6. The YAML form of every IG fixture loads and renders identically to
   its JSON form.
7. Every IG fixture exports to JSON, YAML, Markdown, and a PDF of
   exactly one page, with must-show content complete.

## 11. Later (not version 1)

- `Patient/$summary` against a user-supplied FHIR server.
- SMART Health Links: decode `shlink:/` links and QR codes carrying IPS.
- FHIR XML input.
- Side-by-side comparison of two summaries.
- Validation hand-off to the HL7 FHIR Validator.
- Tagged (accessible) PDF / PDF/UA for the one-page summary.
- Multi-page full-summary PDF export.

## 12. References

- HL7 FHIR IPS Implementation Guide 2.0.1: <https://hl7.org/fhir/uv/ips/>
- IPS Composition profile: <https://hl7.org/fhir/uv/ips/StructureDefinition-Composition-uv-ips.html>
- IPS package history: <https://hl7.org/fhir/uv/ips/history.html>
- International Patient Summary project: <https://international-patient-summary.net/>
- ISO 27269:2025 Health informatics — International patient summary: <https://www.iso.org/standard/84639.html>
- Lily Design System: <https://lilydesignsystem.com/> and
  npm scope <https://www.npmjs.com/org/lilydesignsystem>
- `yaml` (eemeli/yaml): <https://eemeli.org/yaml/>
- pdfmake: <https://pdfmake.github.io/docs/>
- Sveltia I18n: <https://github.com/sveltia/sveltia-i18n> (npm `@sveltia/i18n`)
- Unicode MessageFormat 2: <https://messageformat.unicode.org/>
- Svelte: <https://svelte.dev/docs/svelte> and SvelteKit: <https://svelte.dev/docs/kit>
