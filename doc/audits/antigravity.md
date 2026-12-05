# International Patient Summary — Repository Audit, Investigation, Assessment & Advice

- **Audited:** 2026-11-30
- **Revision:** `84e9aa9` (`main`, 1 commit ahead of `origin/main` `f18bed0`) plus **27 uncommitted modified files** in the working tree (`international-patient-summary-service-with-axum/Cargo.{toml,lock}` bumping `axa` `0.23.0 → 0.23.1`, and `international-patient-summary-ui-with-svelte/` clinical-safety/loader WIP)
- **Scope:** All seven projects in the monorepo (web viewer, Rust/Axum service, iOS Swift app, Android Kotlin app, mobile translations pipeline, public website + 127 locales + sitemaps, cross-project specs, CI/CD workflows, supply chain, licensing, documentation, and AI agent skills)

---

## Executive Summary & Release Verdict

The repository has a strong architectural foundation: framework-independent FHIR readers, strict Rust memory/checked-arithmetic discipline, memory-only web PHI handling, offline-only encrypted mobile storage, DOMPurify-sanitized narratives, hash-based CSP on the viewer, and byte-identical shared mobile specifications (§1–§7).

However, **significant new functionality landed between 2026-11-25 and 2026-11-30** (`GET /fhir/Bundle` cursor pagination, OIDC + PKCE sign-in / token renewal / RP-initiated logout, `/service/` and `Save to service`, mobile M-VIEW-8 Contents list + LilyThemes, root sitemap generator, and updated AI skills), introducing **new high-severity security, DoS, privacy, and clinical-safety defects** alongside unresolved release blockers:

| Surface / Intended Use | Verdict | Primary Reasons |
| --- | --- | --- |
| **Public website (`international-patient-summary.github.io/`)** | **Hold minor fixes before next publish** | Site builds cleanly and all 127 locales are in sync, but **2 high-contrast Lily themes 404** (and all 63 vendored CSS files are stale vs `0.9.0`), **Norwegian language detection is wired backwards**, multi-word search queries mangle `{@html}` snippets, `spec/licenses/index.md` still contains a **legally false Non-Commercial claim** for `CC-BY-SA-4.0`, and `package.json` declares `"ISC"` with no `LICENSE.md`. |
| **Web viewer — public `/tour/`** | **Hold minor isolation fix** | Tour fixtures are fictional and in-memory, but `/tour/` shares `viewer.doc` with Home and `/service/` without checking `source.kind` — **a real patient record opened on Home or `/service/` renders inside `/tour/`** (and a tour record renders inside `/service/`). |
| **Web viewer — clinical use or connected `/service/`** | **HOLD** | Uncommitted WIP fixes repeated safety sections, URL byte-streaming/cancellation, calendar dates, and name fallback, but major blockers remain: **OIDC discovery endpoints lack HTTPS/scheme validation**; **sign-out race can resurrect a signed-in session**; **panel Observations erase `entered-in-error`/`preliminary` status**; **cyclic `hasMember` causes stack overflow**; **severe allergy reactions are masked by earlier mild ones**; **scoped negation + unresolved entry still shows `None known`**; **wrong-server-base FHIR references misidentify patients**; and `Viewer.svelte` print header still misformats invalid `birthDate`. |
| **Offline iOS & Android apps** | **HOLD (continue RC work)** | **Blood Pressure (`Observation.component`) is silently dropped on both apps** (reproducible in the bundled `bundle-ips-all-sections.json`); **iOS section lookup ignores LOINC system** (can omit Allergies from banner & PDF); **both apps surface `refuted`/`entered-in-error` high-criticality allergies in the danger banner**; **duplicate section keys break M-VIEW-8 Contents (and can blank the entire iOS Summary screen)**; **Android `EncryptedStore` wipes all records on broad `GeneralSecurityException`** while crashing on `ProviderException`; **all 11,115 non-English iOS strings remain `needs_review`**; and mobile CI pulls **unpinned floating Lily HEAD**. |
| **Backend service — shared / multi-patient deployment** | **HOLD** | **Two permanent Stored DoS bugs** allow any `write` caller to permanently break page 1 of `GET /fhir/Bundle` with HTTP `500` (`"entry": {"0": ...}` and trailing `\` in `subject.reference`); **SQL `LIKE` wildcard matching can return the wrong patient name**; **unbounded listing projection allows OOM DoS**; **`_cursor` overflow causes HTTP `500`**; **`CHECK` constraint has a SQL `NULL` bypass**; **no record-level authorization/multi-tenancy (P3-T4)**; and Axa `0.23.1` regressed dev CORS to `*`. |

---

## Part 1 — Audit

### 1.1 Direct Verification Results (2026-11-30)

All checks below were executed directly against the working tree (read-only; no tracked files were modified):

| Project / Check | Command / Scope | Outcome | Details |
| --- | --- | --- | --- |
| **Public Website** | `pnpm run lint && pnpm run check && pnpm run build` | **PASS** | Prettier, ESLint, `svelte-check` (0 errors, 0 warnings), static build (`127` locales synced, `129` URLs, `127` locale sitemaps). |
| **Web Viewer (Lint/Check/Build)** | `pnpm run lint && pnpm run check && pnpm run build` | **PASS** | Prettier, ESLint, `svelte-check` (0 errors, 0 warnings), 65 Lily themes vendored, production static build succeeded (`build/`). |
| **Web Viewer (Unit Tests)** | `vitest run --environment node` (non-DOM suites) | **PARTIAL (354 passed)** | 26/28 non-DOM test files (**354 tests**) passed, including `oidc.test.ts` (16), `http-service.test.ts` (12), `remote.test.ts` (18), `pdf.test.ts` (14), `load.test.ts` (14), `format.test.ts` (21), `locales.test.ts` (14). Full `jsdom` suite & Playwright E2E could not run inside sandbox (`EPERM` reading `/Users/jph/package.json` / loopback bind blocked); the 7 failures under `--environment node` (`narrative.test.ts` 3, `export.test.ts` snapshots 4) were solely due to missing `DOMParser`. |
| **Backend Service (Lint/Unit/MSRV)** | `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo test`, `RUSTUP_TOOLCHAIN=1.98 cargo build --locked --all-targets` | **PASS (offline) / BLOCKED (sockets & DB)** | `fmt`, `clippy` (pedantic + checked arithmetic), and **MSRV 1.98.1 build with `axa 0.23.1` all passed**. Unit tests: **18/18 passed**. Integration `tests/main.rs`: **10 passed**, 10 failed solely on sandbox loopback TCP (`os error 1`), 8 ignored (require `AXA_TEST_DB_URL`). |
| **Mobile Translations & Spec Parity** | `python3 translations.py check`, `diff -rq swift/spec kotlin/spec` | **PASS** | `OK: 65 languages` (`source.json` current, `nothing missing`); all 7 shared spec files (§1–§7) are **byte-for-byte identical** across iOS and Android. |
| **iOS (`IPSKit`)** | `swift test` | **BLOCKED (external path)** | Failed to resolve out-of-repo local dependency `../../../../lilydesignsystem/lily-design-system/lily-design-system-swift` outside the sandboxed workspace (no simulator available either). |
| **Android** | Source & manifest audit | **NOT RUN (sandbox)** | Gradle lock socket / external Lily sibling checkout blocked inside sandbox; audited statically in full. |
| **`AGENTS.md` size limit (< 40 kB)** | `wc -c AGENTS.md */AGENTS.md` | **PASS** | Root: 5,644 B · Kotlin: 5,593 B · Svelte: 3,343 B · Swift: 3,178 B · Axum: 3,100 B (all well under 40 kB). |

### 1.2 Policy & Rule Compliance Scorecard (`AGENTS.md`)

| Rule in Root `AGENTS.md` | Status | Evidence |
| --- | --- | --- |
| **Specification-driven (spec + code + test + plans/tasks)** | **Partial** | Uncommitted viewer WIP updates `spec/index.md`, `plans.md`, `tasks.md`, locales, and tests cleanly. However, service `spec/index.md` still lists P4 listing under "Not in scope yet"; Android `spec/android.md` contradicts `EncryptedStore.kt` on M-STORE-5; both mobile `spec/index.md` omit `M-VIEW-8`. |
| **Frontend/backend single API contract** | **Drift** | Two contract breaks: (1) **10 MB** (`10_000_000` B) on service vs **10 MiB** (`10_485_760` B) on viewer/iOS/Android; (2) root-relative `Bundle.link.next` (`/fhir/Bundle?...`) silently truncates `HttpService.list()` at page 1 when mounted under a reverse-proxy subpath. |
| **One IPS check everywhere (`S-API-2` / `checkIps` / `M-CHECK-1`)** | **Drift** | All 5 error codes, order, and JSON pointers match, **except** service `ips.rs:84` uses RFC 6901 `pointer("/entry/0/resource")` which accepts `"entry": {"0": ...}` (a JSON object), whereas viewer/iOS/Android require an array. Also UTF-8 BOM handling differs (Kotlin & viewer strip BOM; Swift & Rust reject). |
| **Mobile shared spec §1–§7 & translations** | **Pass (parity) / Gap (review)** | §1–§7 are byte-identical; 65 locales pass structural checks. However, **all 11,115 non-English iOS strings are `needs_review`** and `translations.py` preserves `translated` state if English meaning changes. |
| **Patient data privacy & no-logging** | **Mostly strong, 4 gaps** | Strong core (memory-only web, offline encrypted mobile, PII-free service audit logs). Gaps: (1) `narrative.ts` allows `https:` `<img src>` (currently blocked only by CSP); (2) unauthenticated `POST /fhir/Bundle` sends PHI when token is missing/expired; (3) web sign-out race can open a patient record after sign-out; (4) `ExportMenu.svelte:78` calls `console.error(error)`. |
| **Supply-chain 2-day minimum release age** | **FAIL (unenforced in repo)** | No `.cargo/config.toml` exists in repo (relies on host `~/.cargo/config.toml`); neither `pnpm-workspace.yaml` sets `minimumReleaseAge` (only `minimumReleaseAgeExclude`); iOS & Android CI check out **unpinned floating `LilyDesignSystem/lily-design-system` HEAD**; zero GitHub Actions are SHA-pinned. |
| **Toolchains (Rust 2024 / MSRV, Node 26, pnpm 11, TS 6, Swift 6, Kotlin)** | **Partial** | Rust edition 2024 / MSRV 1.98 compiles, **but CI MSRV job is silently shadowed by root `rust-toolchain.toml` (`1.100.0`)** and root `Makefile` calls a non-existent script. Swift 6 & Kotlin-only verified. |
| **Keep `llms.txt` / `llms.json` / `README.md` current** | **Drift** | Root `README.md` still says mobile apps keep summaries "in memory only"; root `AGENTS.md`/`llms.*` report **116 locales** (actual: **127**) and **Axa 0.19** (actual: **0.23.0/0.23.1**); `spec/licenses/index.md` has false Non-Commercial text for `CC-BY-SA-4.0`. |

---

## Part 2 — Investigate (Root-Cause Findings)

### A. Clinical Safety & FHIR Fidelity

#### A1. Blood Pressure (`Observation.component`) Silently Dropped on Both Mobile Apps *(Critical — Clinical Safety)*
- **Locations:**
  - `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/Document.swift:267-270`
  - `international-patient-summary-app-with-kotlin/app/src/main/kotlin/io/github/internationalpatientsummary/app/ips/EntryReader.kt:67-72`
  - Bundled fixture: `international-patient-summary-ui-with-svelte/static/examples/bundle-ips-all-sections.json:1881-1925`
- **Root cause:** Multi-component observations (notably Blood Pressure, encoded with `Observation.component[]` for systolic/diastolic rather than top-level `valueQuantity`) are not read by either Swift or Kotlin. Neither app reads `Observation.component`, `valueRange`, `valueRatio`, or `dataAbsentReason`.
- **Impact:** In the repo's own bundled fixture (`bundle-ips-all-sections.json`), Patricia JORDANA's Blood Pressure (`140 / 80 mmHg`) renders **without any measurement value** on both iOS and Android.

#### A2. FHIR R4 Reference Resolution Can Select the Wrong Patient or Resource *(Critical — Clinical Safety)*
- **Locations:**
  - Web viewer: `international-patient-summary-ui-with-svelte/src/lib/fhir/bundle.ts:17-50`, `src/lib/service/service.ts:118-131`
  - Backend listing SQL: `international-patient-summary-service-with-axum/src/store.rs:150-155`
  - iOS: `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/Document.swift:37-57`
  - Android: `international-patient-summary-app-with-kotlin/app/src/main/kotlin/io/github/internationalpatientsummary/app/ips/BundleIndex.kt:9-42`
- **Root cause:**
  1. **Context-free resolution across all 4 codebases:** Relative references (e.g., `Patient/7`) are resolved without the referring entry's `fullUrl` base URL (FHIR R4 §2.36.4.1). Worse, an **absolute URL** pointing to a missing server (`https://hospital-b.example/fhir/Patient/7`) falls back to `Type/id` and silently resolves to `https://hospital-a.example/fhir/Patient/7`.
  2. **Versioned references broken on iOS & unchecked everywhere:** `Document.swift:54-56` takes `segments.suffix(2)` on `Patient/7/_history/2`, producing `"_history/2"` and failing to resolve; Android and Web strip `/_history/<vid>` without verifying `resource.meta.versionId`.
  3. **iOS missing `fullUrl` Type/id indexing & dictionary collision:** `Document.swift:38-46` puts `fullUrl` and `Type/id` in one dictionary and never extracts `Type/id` from `fullUrl` when `resource.id` is omitted.
  4. **Contained references (`#id`)** are unsupported across all readers.
  5. **Backend `store.rs:154`** additionally uses unescaped `LIKE '%/' || c.reference` (see B2).

#### A3. Panel `Observation`s Erase `entered-in-error`, `preliminary`, `amended`, and `cancelled` Statuses *(High — Clinical Safety, Web Viewer)*
- **Locations:** `international-patient-summary-ui-with-svelte/src/lib/fhir/models.ts:807-808`, `src/lib/components/sections/ResultsTable.svelte:27-42`
- **Root cause:** Whenever `!value && components.length > 0 && status !== 'masked'`, `observationModel()` overwrites `status: 'final'` and `statusLabel: undefined`. `ResultsTable.svelte` relies on `statusLabel` to display status badges.
- **Impact:** A Blood Pressure or multi-component panel marked `entered-in-error`, `cancelled`, or `preliminary` loses its warning label in the web results table, Markdown, and PDF.

#### A4. Severe Allergy Reaction Masked by Earlier Mild Reaction; Mobile Allergy Banner & Detail Gaps *(High — Clinical Safety)*
- **Locations:**
  - Web viewer: `international-patient-summary-ui-with-svelte/src/lib/fhir/models.ts:297-305`, `src/lib/export/pdf.ts:204-211`
  - iOS: `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/Document.swift:98-101, 249`
  - Android: `international-patient-summary-app-with-kotlin/app/src/main/kotlin/io/github/internationalpatientsummary/app/ips/SummaryReader.kt:47-50`, `EntryReader.kt:13-17`
- **Root cause:**
  1. **Web reaction severity (`models.ts:297-305`):** All manifestations across `r.reaction[]` are concatenated, but `severity` takes the **first** reaction's severity. `{ manifestation: ["Rash"], severity: "mild" }` followed by `{ manifestation: ["Anaphylaxis"], severity: "severe" }` displays **"Rash, Anaphylaxis — Mild reaction"**.
  2. **Mobile high-criticality danger banners (`Document.swift:98-101`, `SummaryReader.kt:47-50`):** Neither iOS nor Android excludes `refuted`, `entered-in-error`, `inactive`, or `resolved` allergies from the top alert banner (and iOS also fails to check `entry.absent == nil`). Web `pdf.ts:204-211` similarly includes `refuted`/`entered-in-error`/`inactive` allergies in the PDF danger box, diverging from `PatientBanner.svelte:35-46`.
  3. **iOS drops multiple manifestations (`Document.swift:249`):** `displayOfAny(reaction["manifestation"])` takes only the first manifestation per reaction.
  4. **Android omits allergy reaction severity & allergy type (`EntryReader.kt:13-17`)**, as well as `referenceRange`, `abatement`, `doseNumberPositiveInt`, `lotNumber`, `ImmunizationRecommendation` vaccines, and `Section.emptyReason` text (`Summary.kt:43-53`).

#### A5. Absent / Unknown Negation Can Falsely Display `"None known"` *(High — Clinical Safety, All 3 Readers)*
- **Locations:**
  - Web: `international-patient-summary-ui-with-svelte/src/lib/fhir/composition.ts:158-163, 178-183`, `src/lib/fhir/absent.ts:94-113`, `src/lib/fhir/models.ts:1067, 1097-1111`
  - iOS: `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/Document.swift:144-153`
  - Android: `international-patient-summary-app-with-kotlin/app/src/main/kotlin/io/github/internationalpatientsummary/app/ips/SummaryReader.kt:108-116`
- **Root cause:**
  1. All three readers prioritize `none-known` **ahead of** `not-recorded` and `unresolved > 0`. A section containing `"No known food allergy"` (`429625007`) alongside an **unresolved** `AllergyIntolerance/penicillin` reference is classified as `none-known` — hiding the unresolved allergy behind a reassuring `"None known"` banner.
  2. `absentKindOfResource()` never checks `verificationStatus` (`refuted`, `entered-in-error`) or `clinicalStatus` (`inactive`, `resolved`): a refuted `"No known allergy"` resource still marks the section `none-known`.
  3. When a section contains both real entries and scoped absent entries (e.g., Penicillin allergy + `"No known food allergy"`), `sectionModels()` silently drops `section.absentEntries`.
  4. On Android `SummaryReader.kt:112`, `section.field("emptyReason") != null -> Absent.stateFromEmptyReason(...)!!` uses a non-null assertion `!!` that throws `NullPointerException` if `emptyReason` is non-object/unrecognized.

#### A6. iOS Section Code Lookup Ignores LOINC System *(High — Clinical Safety, iOS)*
- **Locations:** `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/Document.swift:112, 118` (vs Android `SummaryReader.kt:79-84` and Web `composition.ts:50-56`)
- **Root cause:** Swift picks the **first** coding in `section.code.coding` without checking `system == "http://loinc.org"`. If a local or SNOMED coding appears before LOINC `48765-2`, iOS treats Allergies as a generic section, appends a spurious omitted Allergies section, and **drops high-criticality allergies from the top alert banner and PDF**.
- **Secondary issue (all 3 readers):** Falling back to any non-LOINC coding for `SectionKey` lookup can misclassify local codes colliding with LOINC strings; and Web `SectionView.svelte:46` mislabels non-LOINC fallback codes as `"LOINC <code>"`.

#### A7. Unbounded Recursion (Stack Overflow DoS) on Cyclic FHIR References *(High — Availability)*
- **Locations:**
  - Web: `international-patient-summary-ui-with-svelte/src/lib/fhir/models.ts:789-795` (`Observation.hasMember`), `src/lib/fhir/summary.ts:96-98` (`PractitionerRole`)
  - Android: `international-patient-summary-app-with-kotlin/app/src/main/kotlin/io/github/internationalpatientsummary/app/ips/SummaryReader.kt:73-75` (`PractitionerRole`)
  - iOS: `international-patient-summary-app-with-swift/IPSKit/Sources/IPSKit/JSON.swift:74-118` (unbounded JSON nesting depth)
- **Root cause:** No `visited` set guards recursive reference resolution (and Swift's custom JSON parser has no nesting depth cap). A cyclic `Observation.hasMember` or `PractitionerRole`, or deeply nested JSON under 10 MiB, crashes the tab/app with stack overflow.

#### A8. Decimal Precision Loss on Browser JSON/YAML Export & Backend Storage *(Medium–High — Data Integrity)*
- **Locations:**
  - Web: `international-patient-summary-ui-with-svelte/src/lib/fhir/parse.ts:85, 160`, `src/lib/export/json.ts:5`, `src/lib/export/yaml.ts:23`
  - Service: `international-patient-summary-service-with-axum/Cargo.toml:22` (`serde_json` without `arbitrary_precision`), `src/routes.rs:46` (`Json<Value>`)
- **Root cause:** Standard JS `JSON.parse` and Rust `serde_json::Value` decode FHIR `decimal` primitives into IEEE-754 `f64`, silently dropping trailing zeros (`1.2300 → 1.23`) and rounding >15–17 significant digits (`0.123456789012345678 → 0.12345678901234568`). (Both mobile apps already preserve raw JSON decimal tokens cleanly.)

#### A9. Date, Timezone & Age Defects Across Readers *(Medium — Clinical Safety)*
- **Web `formatAge` (`format.ts:106-112, 294-309`):** Parses date-only `YYYY-MM-DD` as UTC midnight and passes it to Lily `ageParts(birth, at)`, which **fabricates hour/minute precision for newborns `< 2 days` old** (e.g., `"38 hours"` from a date-only field) and shifts "today" across UTC offsets (making a baby born today in UTC+9 appear unborn, or tomorrow's date in UTC-8 produce an age).
- **Web print header (`Viewer.svelte:32`):** Missed by uncommitted WIP — still uses `formatFhirDate(doc.patient?.birthDate, ...)` instead of `formatCalendarDate`, so invalid `birthDate` like `2025-02-28T12:00:00Z` gets reformatted in print headers.
- **iOS `FHIRDate` & `ageText` (`Format.swift:99-102, 146-151`, `SummaryPDF.swift:92`):** Splits on `"T"` without validating the time portion (`"2020-01-05Tgarbage"` formats as `"5 January 2020"` and computes an age); computes "today" in UTC rather than local calendar; and `SummaryPDF` ignores its `now` parameter when computing age. Also two Swift age test functions (`FormatTests.swift:59-61`, `FormatEdgeTests.swift:33-35`) are **empty stubs with zero assertions**.
- **Deceased patient age (both mobile apps):** Neither iOS nor Android checks `patient.deceasedBoolean` / `deceasedDateTime`, displaying a live incrementing age for deceased patients.
- **Web `formatFhirDate` (`format.ts:138-157`):** Validates the date prefix of `dateTime` strings, not the time portion (`2025-02-28T24:00:00Z` rolls over to Mar 1 in V8), and formats into local timezone without displaying the timezone offset.

#### A10. PDF Generation & Multi-Section / Contents Defects *(Medium–High)*
- **iOS PDF (`SummaryPDF.swift`, `PDFPlan.swift`):**
  - Silently drops unresolved references (`PDFPlan.swift:83`, `SummaryPDF.swift:110`, violating `M-READ-1`).
  - Does not order Alerts ahead of Allergies (`SummaryPDF.swift:106`, violating `M-PDF-1`).
  - Never trims or omits narrative-only sections like `patientStory` (`PDFPlan.swift:83, 117`, violating `M-PDF-2`).
  - Lacks `keepWithNext` (orphaned headings), BiDi isolates for RTL, and background threading (runs synchronously on `@MainActor`).
- **Android PDF (`OnePage.kt:195-196, 210`, `EntryReader.kt:60-65`):** Puts free-text dates (`onsetString: "childhood"`, `"spring"`) into `DetailKind.DATE` and sorts lexicographically descending — `"spring"`/`"childhood"` sort **higher than `"2026-11-30"`**, causing old free-text items to displace recent dated records during trimming.
- **Web PDF (`pdf.ts:204-211, 224-250`):** Does not filter `refuted`/`entered-in-error`/`inactive` entries from the danger box; duplicates section titles in `notShown` when two sections share a `SectionKey`.
- **M-VIEW-8 Contents & Duplicate Sections (iOS & Android):**
  - On iOS (`SummaryViewController.swift:89, 178-191`), duplicate sections with the same LOINC code produce duplicate `key`s, breaking `ForEach`/`ScrollViewReader`. Critically, line 178 uses `if let summary = try? InternationalPatientSummary(...)` with **no fallback**: if Lily rejects duplicate keys or throws, **the entire Summary screen renders blank**.
  - On Android (`SummaryScreen.kt:114-116, 156-157`), duplicate keys jump only to the first section, `.plus(2)` hardcodes Lily's internal lazy layout offset, and `Sections.kt:26-34` passes **camelCase** keys (`"vitalSigns"`) to Lily instead of **kebab-case** (`"vital-signs"`), unlike iOS (`Sections.swift:39-50`).
- **Dosage & Performer silent drops (Web & iOS):** Web `summariseDosage()` (`format.ts:325-345`) reads only `dosage[0]` and drops `asNeededCodeableConcept`/`repeat.when`/`patientInstruction`; `immunizationModel()` (`models.ts:508`) drops `Practitioner` performers without `actor.display`. iOS `Document.swift:253-254` reads only `dosage[0].text` and omits `Device.type` (`line 223-233`).

---

### B. Security, Privacy & Authentication

#### B1. Backend Service: Stored DoS (Permanent HTTP 500 on `GET /fhir/Bundle`) via `"entry": {"0": ...}` *(Critical — Availability / S-API-2 Parity)*
- **Locations:** `international-patient-summary-service-with-axum/src/ips.rs:83-88`, `src/store.rs:150`
- **Root cause:** `ips::check` locates the Composition using `bundle.pointer("/entry/0/resource")`. Per RFC 6901, segment `"0"` matches a JSON object key `"0"` as well as array index `0`. `POST /fhir/Bundle` therefore accepts and stores `{"resourceType":"Bundle","type":"document","entry":{"0":{"resource":{"resourceType":"Composition",...}}}}`.
- **Exploit / Impact:** `store::list` executes `FROM jsonb_array_elements(d.bundle -> 'entry')`. Postgres throws `ERROR: cannot extract elements from an object` (SQLSTATE `22023`). Because listing orders newest-first, a single malicious or malformed `POST` **permanently breaks `GET /fhir/Bundle` page 1 with HTTP `500` for every caller** until an admin deletes that UUID.

#### B2. Backend Service: Stored DoS & Wrong Patient Name via Unescaped SQL `LIKE` *(High — Availability & Data Integrity)*
- **Locations:** `international-patient-summary-service-with-axum/src/store.rs:151-155`
- **Root cause:** `OR e ->> 'fullUrl' LIKE '%/' || c.reference` interpolates untrusted JSON `Composition.subject.reference` directly into a SQL `LIKE` pattern without escaping `%`, `_`, or `\`.
- **Exploit / Impact:**
  1. **Permanent Stored DoS:** A `subject.reference` ending in `\` (e.g., `"Patient/1\\"`) passes `ips::check` and causes Postgres to throw `ERROR: LIKE pattern must not end with escape character` (`22025`), breaking `GET /fhir/Bundle` with HTTP `500`.
  2. **Wrong Patient Name:** Any `_` or `%` in `c.reference` acts as a SQL wildcard, matching an unrelated earlier entry in the Bundle and displaying the wrong patient's name in the listing.

#### B3. Backend Service: No Record-Level Authorization / Multi-Tenancy *(Critical for Shared Deployment — P3-T4)*
- **Locations:** `international-patient-summary-service-with-axum/src/policy.json`, `migrations/20261115000000_create_ips_documents.up.sql`, `src/store.rs:85-92, 126-174`
- **Root cause:** `ips_documents` has no owner/patient/tenant column and `policy.json` authorizes purely by global role (`read`/`write`/`admin`). Now that `GET /fhir/Bundle` (P4-T1) is live, any `read` token can enumerate every patient's name, summary title, date, and UUID across the entire database and retrieve every clinical record.

#### B4. Backend Service: Additional Data-Integrity, DoS, Performance & CORS Defects *(Medium–High)*
1. **PostgreSQL `CHECK` constraint SQL `NULL` bypass (`migrations/20261115000000_create_ips_documents.up.sql:7-11`):** Missing JSON keys make `bundle->>'...' = ...` evaluate to SQL `NULL`, which Postgres `CHECK` accepts (violating spec §3).
2. **Unbounded `GET /fhir/Bundle` OOM DoS (`src/store.rs:134-150`, `src/routes.rs:77, 164-190`):** Neither `ips::check` nor `store::list` validates the type or bounds the size of `Composition.title`, `date`, or `Patient.name`. Storing 100 valid `<10 MB` Bundles with large `title`/`name` values causes a single `GET /fhir/Bundle?_count=100` to allocate ~1–2 GB in `serde_json::to_vec`.
3. **`_cursor` overflow -> HTTP `500` (`src/routes.rs:90-99`, `src/store.rs:157`):** `Cursor::parse` accepts `i64` values up to `i64::MAX`, which overflow Postgres `interval_mul` (`float8` rounding to `2^63`, SQLSTATE `22008`), turning a `400` invalid cursor into a `500`.
4. **Generic plan defeats keyset index (`src/store.rs:156-158`):** `WHERE $1::bigint IS NULL OR (d.created_at, d.id) < (...)` prevents PostgreSQL's generic plan (after 5 executions) from using an `Index Cond` seek on `ips_documents_created_at`, degrading deep pagination to `O(N)`.
5. **Dev CORS `*` regression in Axa `0.23.1` (`src/lib.rs:34-40`):** Leaving `cors_origins: None` now causes Axa `0.23.1` to default non-production CORS to `vec!["*"]` (permissive CORS + bypassed `cross_site_guard`), contradicting spec S-WEB-1 / §7.
6. **JSON `\u0000` -> HTTP `500` (`src/ips.rs`, `src/store.rs:67-78`):** `serde_json` accepts NUL escapes that Postgres `jsonb` rejects with `22P05`, returning `500`.
7. **Operational gaps:** `DB_STATEMENT_TIMEOUT_MS` defaults to `0` (unlimited); `ips-service check` returns before calling `auth::from_env()` (missing prod auth fails only at `start`); `ips_access_log` lacks an `(at)` index for retention pruning; PASETO key rotation requires restart; `src/routes.rs:166` uses `count.saturating_add(1)` (violating `AGENTS.md` checked-arithmetic rule `RCA-INT-4`).

#### B5. Web Viewer OIDC + PKCE Security & Session Race Vulnerabilities *(High — Security & Privacy)*
- **Locations:** `international-patient-summary-ui-with-svelte/src/lib/service/oidc.ts:73-90, 96-114, 133-135, 190-204, 226-259`, `src/lib/remote.svelte.ts:130-238`, `src/lib/service/http-service.ts:57-61, 94-106, 122-130`, `src/routes/service/+page.svelte:31-49, 134`, `src/lib/tour.svelte.ts:25-28, 70`
- **Findings:**
  1. **No HTTPS/scheme validation or `redirect: 'error'` on OIDC `issuer` and discovery endpoints (`oidc.ts:73-90, 103, 198, 238`):** Unlike `HttpService.serviceRoot()`, `discover()` accepts `http://` or non-HTTP(S) endpoints from `VITE_IPS_OIDC_ISSUER` or the discovery JSON, passing `authorization_endpoint` and `end_session_endpoint` directly to `location.assign()` and POSTing PKCE `code_verifier`/`code`/`refresh_token` without scheme checks or `redirect: 'error'`.
  2. **Sign-out race resurrects session & leaks post-sign-out PHI (`remote.svelte.ts:130-214`):** `RemoteSession` has no session generation / `AbortController`. If `signOut()` runs while `#token()`'s `refreshSession()` is in flight, line 205 writes `this.session = await refreshSession(...)`, **re-signing the tab back in after explicit sign-out**. In-flight `open()`, `refresh()`, and `save()` similarly repopulate `viewer.doc`, `this.summaries`, and `this.saveResult` after sign-out. Also `401` expiry (`lines 230-234`) does **not** call `viewer.clear()`, leaving the expired service record visible on Home.
  3. **Tour / Service state collision (`tour.svelte.ts:27, 70` vs `remote.svelte.ts:142` vs `/service/+page.svelte:48`):** Both set `source.kind = 'service'`, and `tour.svelte.ts:27` checks only `viewer.doc` with no source guard. Opening a **real patient document** on Home or `/service/` causes `/tour/` to render that real patient inside the Tour; opening a Tour document renders it on `/service/` (violating F-SIGN-7).
  4. **Unauthenticated `POST /fhir/Bundle` sends PHI (`http-service.ts:57-61, 94-106`):** When `#token()` returns `undefined`, `create()` still transmits the entire patient Bundle over the network just to elicit a `401`.
  5. **Destructive single-click delete with no confirmation (`/service/+page.svelte:134`):** Clicking Delete immediately sends `DELETE /fhir/Bundle/{id}` with zero confirmation dialog.
  6. **Additional OIDC/`HttpService` bugs:** `usernameOf()` (`oidc.ts:253`) decodes JWT via Latin-1 `atob()` (corrupting non-ASCII names like Welsh/Chinese into mojibake); `finishSignIn()` (`oidc.ts:135`) calls `JSON.parse(raw)` without `try/catch`; `?error=` callback without `state` is ignored; `HttpService` calls `response.json()` outside `#call()`'s `try/catch`; `HttpService.#call()` & `oidc.ts` omit `referrerPolicy: 'no-referrer'`; `SaveToService.svelte:22` permits duplicate saves after success; `footer.privacy` unconditionally says `"Nothing is uploaded, stored, or shared."` even on `/service/`; dev CSP (`vite.config.ts:10, 37-40`) omits `localhost` when `NODE_ENV` isn't explicitly exported.

#### B6. Web Narrative Sanitizer Defense-in-Depth Gaps *(Medium — Security & Privacy)*
- **Locations:** `international-patient-summary-ui-with-svelte/src/lib/fhir/narrative.ts:59-74, 87-94, 123-138`
- **Root cause:**
  1. `SAFE_IMG` allows `https:` image URLs (tracking-pixel / IP-leak vector in narratives, currently blocked only by CSP `img-src 'self' data: blob:`, not by the sanitizer itself).
  2. `ALLOWED_ATTR` allows unprefixed `name` (DOM clobbering on `document.<name>` without `SANITIZE_NAMED_PROPS: true`), and prefixing `id` to `narrative-<id>` breaks intra-narrative `href="#<id>"` links.
  3. `narrativeToText()` reads `doc.body.textContent` without stripping `<script>`/`<style>` nodes first, leaking raw script/CSS text into Markdown export when `includeNarrative: true`.

#### B7. Mobile Encrypted Storage, Privacy Cover & Share Lifecycle *(High — Data Loss & Privacy)*
- **Android (`EncryptedStore.kt`, `AppViewModel.kt`, `MainActivity.kt`, `App.kt`):**
  1. **Destructive wipe on transient crypto/key errors (`EncryptedStore.kt:105-119, 195-199`):** Catches the entire `GeneralSecurityException` family and wipes the whole store (or deletes a summary file immediately inside the loop at line 131 before checking whether subsequent reads hit `StoreUnavailable`). Conversely, **`ProviderException`** (Android Keystore HAL runtime error) is uncaught and crashes the app; `KeyPermanentlyInvalidatedException` in `keys.key()` is caught as `StoreUnavailable`, leaving the app permanently stuck instead of wiping per `spec/android.md:183-186`.
  2. **Write amplification & off-main-thread Compose state writes (`AppViewModel.kt:115-126`, `EncryptedStore.kt:152-156`):** Every edit (including toggling a relationship) re-encrypts, `fsync`s, and atomically renames **every** stored summary file on disk, and mutates Compose `mutableStateOf` fields (`saving`, `storageProblemVisible`) from the background `writer` thread. Also `Files.move(..., ATOMIC_MOVE)` (`EncryptedStore.kt:211`) has no fallback if `AtomicMoveNotSupportedException` occurs.
  3. **Share temp-file & Recents privacy bugs (`MainActivity.kt:63-73, 130-134, 162-180`, `App.kt:210-215`):** `sharing: ShareFiles.Prepared?` is lost on rotation/fold (leaking plaintext in `cacheDir/share/` until cold launch); `sharing?.remove()` runs immediately when the chooser returns (potentially before async recipients finish reading); `ShareFiles.intent` runs unguarded I/O on the main thread; `onResume()` unconditionally drops the privacy cover (`focused.value = true`).
- **iOS (`EncryptedStore.swift`, `KeychainKeys.swift`, `SummaryStore.swift`, `project.pbxproj`):**
  1. **Backup-exclusion logic bug & macOS test failure (`EncryptedStore.swift:69-83, 205-211`, `EncryptedStoreTests.swift:36, 64-75`):** `load()` calls `try prepareDirectory()` *before* checking whether `index.sealed` exists (if `setResourceValues([.isExcludedFromBackupKey: true])` fails, an empty store is falsely marked `isWritable = false`). The failing macOS host test writes to `temporaryDirectory`, where Time Machine xattrs are restricted/ignored. Signed iOS device verification in `Application Support` remains unverified.
  2. **Corrupted Keychain key (`KeychainKeys.swift:27`):** Throws `errSecDecode`, which `EncryptedStore.load()` treats as temporary `unavailable()` rather than confirmed key damage — permanently wedging writes until `Clear all`. Reinstall also leaves stale Keychain keys unrotated.
  3. **Main-thread sync crypto I/O (`SummaryStore.swift:12-18, 118-129`):** Encrypts/decrypts up to 10 MiB files synchronously on `@MainActor`.
  4. **Dead code & App Store export flag:** Unused `ShareFile` (`SummaryStore.swift:146-167`) contradicts `M-PRIV-1` and is still referenced by `spec/ios.md:40` and tests; `project.pbxproj:414, 444` declares `INFOPLIST_KEY_ITSAppUsesNonExemptEncryption = NO` despite AES-256-GCM at-rest encryption (`CryptoKit`), requiring legal/App Store export-compliance verification.
- **Both mobile apps — Patient Grouping & Bulk Deletion (`People.swift`, `People.kt`):** Transitive grouping merges on partial `birthDate` (e.g., `"1980"`) or shared/placeholder identifiers; `"Forget this person"` deletes every summary in the transitive cluster without showing the count or list of records in the confirmation prompt.

---

### C. Review of Uncommitted Working Tree Changes (27 Files)

1. **`international-patient-summary-service-with-axum/Cargo.{toml,lock}` (`axa 0.23.0 → 0.23.1`):**
   - Verified against cached crate source: `axa 0.23.1` only adds `Settings::refuse` / `Settings::retired` in `axa/src/config.rs`. Builds cleanly on Rust 1.98.1 and 1.100.0; `fmt` and `clippy` pass. Safe to commit once bundled with the `Cargo.lock` check, **but** note the Axa `0.23.x` dev CORS `*` regression (B4.5) still applies.
2. **`international-patient-summary-ui-with-svelte/` (25 files):**
   - **What is solid:** Repeated allergy/alert sections in `PatientBanner.svelte` and `pdf.ts` (keyed by `IpsSection` identity); distinguishing `"No active allergies/alerts listed in this section"` from `none-known` across all 4 locales; `loadUrl()` `cache: 'no-store'` + streamed byte-counting + stream cancellation; `ViewerState.load()` aborting superseded/unmounted loads (F-LOAD-8); `calendarDate()` rejecting impossible dates (`2025-02-30`, `1900-02-29`); `formatHumanName()` skipping blank/title-only names in mobile order.
   - **Gaps / missed paths in the WIP to fix before committing:**
     - `Viewer.svelte:32` print header still calls `formatFhirDate(doc.patient?.birthDate, ...)` instead of `formatCalendarDate`.
     - `parseText()` (`parse.ts:175-178`) still hardcodes `MAX_INPUT_BYTES`, ignoring custom `maxBytes` passed to `loadFile()`/`loadUrl()`, and non-fatal `TextDecoder` replacement bytes (`U+FFFD`) can expand an exact-limit invalid-UTF-8 stream past `MAX_INPUT_BYTES`.
     - `loadExample()` (`load.ts:106-116`) does not catch network errors (misreported as `notJsonOrYaml`).
     - `formatAge()` (`format.ts:294-309`) still fabricates hours/minutes for newborns and drifts across UTC offsets (see A9).
     - `pdf.ts:204-211` danger box still doesn't filter `refuted`/`entered-in-error`/`inactive` allergies, and `notShown` can list duplicate section titles.

---

### D. Cross-Platform Parity & Localization

1. **Mobile Translation Review Governance (`translations.py:165-174, 188-191`):**
   - All 65 locales pass structural checks (`OK: 65 languages`, including the new `summary.contents` / `summary_contents` string).
   - **Critical governance gap:** All **11,115 non-English iOS strings** are `needs_review`, Android tracks no review state, and `translations.py generate` preserves `translated` state whenever the translated text is unchanged — **even if the English source string's clinical meaning changes**.
   - `PLACEHOLDER` check (`translations.py:53, 98-102`) does not catch stray unescaped `%` characters (which crash `String(format:)` / `Context.getString()`), and `english()` (`line 79`) asymmetrically omits `\\`, `\@`, `\?` unescaping.
2. **Service ↔ Viewer ↔ Mobile API/Check Parity:**
   - **10 MB vs 10 MiB mismatch:** Service `BODY_LIMIT = 10_000_000` bytes (`src/lib.rs:30`), while viewer (`parse.ts:12`), iOS (`Check.swift:32`), and Android (`Check.kt:28`) use `10_485_760` bytes (10 MiB).
   - **Subpath pagination break:** Backend `routes.rs:151` emits root-relative `/fhir/Bundle?...`, which `http-service.ts:128` drops whenever `HttpService` is configured with a path prefix (e.g. `https://ips.example/api/`).
   - **Mobile Name Normalization & Grouping Parity:** Swift folds width & `ø`/`ł`; Kotlin uses `NFD` (missing `NFKD` fullwidth & `ø`/`ł`/`ß`); Android person list uses `person.newest` only while Swift scans all summaries of the person for name/DOB.

---

### E. Public Site, Sitemaps, CI/CD, Supply Chain, Licensing & Docs/Skills

#### E1. Public Website Bugs (`international-patient-summary.github.io/`)
1. **Live 404s on High-Contrast Accessibility Themes (High):** `static/assets/themes/` has **63 stale CSS files** (all 63 differ from installed `@lilydesignsystem/themes@0.9.0`) and is **missing `dark-high-contrast.css` and `light-high-contrast.css`** — both advertised by `@lilydesignsystem/svelte-picker-bar@0.10.0` (65 themes), causing live 404s when selected. `site-check.yml` checks `sync:content` but never checks `sync:lily`.
2. **Norwegian Browser Language Detection Backwards (Medium):** `src/lib/locales.js:152` defines `LANGUAGE_ALIASES = { nb: 'no', nn: 'no' }`, but the site's locales are `nb-001` and `nb-no` (`no-*` does not exist) — breaking auto-detection for Norwegian browsers.
3. **Search Snippet `{@html}` Mangling (Medium):** `src/lib/search.js:37-42` applies `<mark>` replacement per query word in a loop over already-escaped HTML; multi-word queries matching `mark` or HTML entity substrings (`amp`, `quot`, `lt`, `gt`) corrupt the rendered HTML in `SearchGate.svelte:79`.
4. **Defense-in-Depth & Subpath/SEO/A11y/Privacy Gaps (Low–Medium):** No CSP configured in `vite.config.js` or `app.html`; `markdown.js:58, 70-76` passes raw HTML and unfiltered link schemes through `Marked` (current 127 locales are clean); `BASE_PATH` subpath builds break hardcoded `/` paths in `[locale]/+page.svelte:34`, `SearchGate.svelte`, and `+layout.svelte:180`; no `<link rel="canonical">` / `hreflang` in `<head>`; hardcoded English ARIA landmark labels on localized pages; `about/+page.svelte:56-57` omits saved locale from browser-storage disclosure.

#### E2. Two Disconnected Sitemap Systems (`tools/gen_sitemap.py` vs `scripts/build-sitemap.mjs`) *(Medium)*
- Commit `f18bed0` added `tools/gen_sitemap.py`, which writes root `sitemap.xml` (index) + `sitemaps/<code>.xml` (127 files with `hreflang` alternates).
- **Never deployed:** `bin/publish` pushes **only** `international-patient-summary.github.io/`, whose `scripts/build-sitemap.mjs` generates a flat `build/sitemap.xml` with **zero `hreflang` alternates** and unreferenced `<locale>/sitemap.xml` files. Meanwhile `.gitignore:5-6` ignores root `sitemap.xml` and `sitemaps/`, yet 128 generated XML files are tracked in git at repo root.
- **Additional `gen_sitemap.py` bugs:** Hardcodes `DEFAULT_LOCALE = "en-us"` (conflicting with the site's `DEFAULT_LOCALE = 'en-001'`); uses `saxutils.escape()` inside double-quoted attributes without escaping `"`/`'`; emits UN M.49 `-001` and ISO 639-3 tags as `hreflang` (which Google Search rejects in `hreflang`).

#### E3. CI/CD, Reproducible Builds & Supply Chain *(High)*
1. **MSRV CI Job Shadowed by `rust-toolchain.toml`:** Root `rust-toolchain.toml` pins `1.100.0`, overriding `dtolnay/rust-toolchain@1.98` in `.github/workflows/service-check.yml:50-56` (so CI never actually tests Rust 1.98). Also `service-check.yml` `paths:` omits `rust-toolchain.toml`.
2. **Broken Root `Makefile`:** `Makefile:3-4` calls non-existent `bin/make-test-minimum-supported-rust-version` (actual file: `bin/test-minimum-supported-rust-version`, which itself has a prefix-unbounded `grep` and ignores multiple Cargo.toml agreement).
3. **Unpinned Floating Lily Checkouts & Zero SHA-Pinned Actions:** `ios-check.yml:33-36` and `android-check.yml:31-34` check out `LilyDesignSystem/lily-design-system` with **no `ref:`**; zero GitHub Actions across all 9 workflows are pinned to commit SHAs; `Containerfile` base images (`rust:1.100.0-slim-trixie`, `gcr.io/distroless/cc-debian13:nonroot`) lack SHA256 digest pins.
4. **Supply-Chain Cooldowns Missing From Repo Config:** No `.cargo/config.toml`; neither `pnpm-workspace.yaml` sets `minimumReleaseAge`; `.github/dependabot.yml` omits `github-actions` for `/international-patient-summary.github.io` and falsely says iOS has no external dependencies.
5. **Publishing & Workflow Security Gaps:** `publish-site.yml:50` uses unverified `ssh-keyscan` (TOFU MITM); `bin/publish:15` silently ignores unknown args (e.g., `--help`, `--dryrun`) and **pushes live to `main`** without checking `locales/` sync, branch, or build; `site-check.yml` runs only on PRs (not `main` pushes) and omits `sync:lily`; nested `pages.yml` and viewer `ci.yml` grant top-level `pages: write` / `id-token: write`.

#### E4. Licensing, Documentation & Newly Committed AI Skills (`84e9aa9`) *(Medium–High)*
1. **Legally False License Text (`spec/licenses/index.md:45-48`):** After commit `8099782` switched `CC-BY-NC-SA-4.0` to `CC-BY-SA-4.0`, the spec still states: *"**CC-BY-SA-4.0** requires attribution, **allows only non-commercial use**..."* — legally inaccurate for CC-BY-SA-4.0.
2. **Website License Mismatch:** `international-patient-summary.github.io/package.json:7` still declares `"license": "ISC"` and the published subtree contains **no `LICENSE.md`**.
3. **Factual Drift in Root Docs:** `README.md:15` falsely claims mobile apps keep summaries "in memory only" (contradicting `M-STORE`); `AGENTS.md`, `llms.txt`, `llms.json` report **116 locales** (actual: **127**) and **Axa 0.19** (actual: **0.23.x**); service `spec/index.md` still lists P4 listing as "Not in scope yet"; Android `AGENTS.md`/`spec/android.md` falsely claim `ips/` has no `android.*` imports (`Format.kt` imports `android.icu.*`).
4. **Issues in Newly Committed AI Skills (`84e9aa9`):**
   - `skills/international-patient-summary-maintainer-skill/SKILL.md:45` repeats the broken `bin/make-test-minimum-supported-rust-version` path; **line 59 bakes ephemeral session working-tree state into a permanent skill** (*"The working tree usually holds other sessions' uncommitted edits..."*); line 30 repeats the inaccurate claim that all workflows run on `main`.
   - `skills/international-patient-summary-skill/SKILL.md:28` claims *"Everything stays in the browser: no upload, no localStorage, IndexedDB, or cookies"* — stale after OIDC/service sign-in (`Save to service`), `localStorage` picker preferences, and `sessionStorage` PKCE state.

---

## Part 3 — Assess

### 3.1 Delta Since the 2026-11-25 Readiness Audit

- **Meaningful progress in uncommitted WIP:** The web viewer's uncommitted working tree directly addresses much of IPS-02 (repeated safety sections in banner & PDF), IPS-05 (calendar date validation + human name fallback), and IPS-06 (`cache: 'no-store'`, streamed byte counting, Home load cancellation). Both mobile apps already fixed decimal token preservation and per-share temp directories.
- **Unresolved carry-over blockers:** IPS-01 (context-aware FHIR reference resolution across all readers), IPS-03 (reaction severity pairing & scoped-negation + unresolved state precedence), IPS-04 (iOS LOINC system matching), IPS-05 (lossless decimal export on web/service), IPS-07 (iOS device backup exclusion + Android `GeneralSecurityException` wipe), IPS-08 (service record-level access P3-T4), IPS-09 (Postgres `CHECK` `NULL` bypass & backup/restore drill), IPS-10 (patient grouping/deletion), IPS-11 (65-language clinical review & `translations.py` invalidation), IPS-12 (unpinned Lily & shadowed MSRV), IPS-13 (README/llms drift & publish gates), IPS-14 (Android write amplification).
- **New risk surface added since Nov 25:** Four major additions introduced brand-new high-severity defects that were not present on Nov 25:
  1. Service `GET /fhir/Bundle` (`37da87f`) → 2 permanent Stored DoS bugs (`"entry": {"0": ...}` & SQL `LIKE` `\`), wrong-patient wildcard matching, OOM DoS, `_cursor` 500 overflow, generic-plan index defeat, and subpath truncation.
  2. Viewer OIDC + `/service/` (`4873d88`, `e5aeae0`, `f6d11ad`) → unvalidated discovery endpoints, sign-out session resurrection race, Tour/Service PHI crossover, unauthenticated PHI POST, single-click unconfirmed delete, non-ASCII username mojibake.
  3. Mobile M-VIEW-8 + LilyThemes (`73e1480`, `6b979cd`) → duplicate-key blank screen on iOS & camelCase key mismatch on Android.
  4. Root sitemaps & AI skills (`f18bed0`, `84e9aa9`) → disconnected undeployed sitemaps, stale/ephemeral skill instructions.

### 3.2 Systemic Root Causes (Why Defect Classes Recur)

1. **Duplicated FHIR reading logic across 4 languages without a shared conformance fixture suite:** Reference resolution, section code matching, absent-state precedence, `Observation.component`, `S-API-2`, and allergy filtering are implemented independently in TypeScript, Swift, Kotlin, and Rust/SQL — causing continual cross-platform clinical drift (e.g., Blood Pressure working on web while silently blank on iOS & Android; `entry` as an object accepted by Rust while rejected by the other three).
2. **Tests mirroring implementation shortcuts:** Unit tests frequently derive expected outputs using helper logic shared with the code under test (or test happy-path IG fixtures only), missing adversarial inputs (cyclic `hasMember`, `"entry": {"0": ...}`, trailing `\`, multi-server `Patient/7`, multi-severity reactions, duplicate sections, stale sign-out promises).
3. **Host-dependent configuration instead of repo-enforced controls:** Supply-chain publish ages (`Cargo`, `pnpm`), sibling Lily checkouts (`../../../lilydesignsystem/...`), and MSRV invocation depend on developer machine setup rather than self-contained repository configuration.

---

## Part 4 — Advise (Prioritized Action Plan)

### P0 — Immediate Blockers (Fix Before Any Clinical Use or Shared Service Deployment)

1. **Backend Service — Fix Stored DoS, SQL `LIKE`, `CHECK` Constraint & Cursor Safety**
   - `src/ips.rs:83-88`: Replace `bundle.pointer("/entry/0/resource")` with explicit `bundle.get("entry").and_then(Value::as_array)...`. Reject `\0` in JSON strings (or map Postgres `22P05` to `422`).
   - `src/store.rs:150-158`: Replace `LIKE '%/' || c.reference` with exact non-wildcard suffix matching (and context-aware `fullUrl` base resolution); guard `jsonb_typeof(title/date/name)` and bound extracted field lengths; split `store::list` into two queries (no `$1 IS NULL OR`) so PostgreSQL uses `ips_documents_created_at` index seeks; bound `Cursor.micros < 2^53` in `routes.rs:90-99`.
   - New forward migration: harden `ips_documents_is_document_bundle` with `jsonb_typeof(bundle) = 'object'`, `IS NOT NULL`, and `jsonb_typeof(bundle -> 'entry') = 'array'`.
   - `src/lib.rs:34-40`: Set `cors_origins: Some(&[])` to restore spec S-WEB-1 in development under Axa `0.23.1`.
   - *Accept when:* Adversarial integration tests verify `"entry": {"0": ...}` returns `422`, `subject.reference` with `\` / `%` / `_` cannot trigger `500` or misidentify patients, `micros = i64::MAX` returns `400`, and `EXPLAIN` shows an `Index Scan` on page 2+.

2. **Web Viewer — Harden OIDC, Fix Sign-Out Race & Isolate `/tour/` vs `/service/`**
   - `src/lib/service/oidc.ts`: Enforce `https:` (or dev literal loopback `http:`) on `issuer`, `authorization_endpoint`, `token_endpoint`, and `end_session_endpoint`; add `redirect: 'error'` and `referrerPolicy: 'no-referrer'`; wrap `JSON.parse(raw)` in `try/catch`; decode `usernameOf()` as UTF-8 (`TextDecoder`); handle `?error=` without `state`.
   - `src/lib/remote.svelte.ts`: Add a monotonic session generation counter + `AbortController` aborted in `signOut()` so in-flight `#token()` refreshes, `open()`, `refresh()`, and `save()` can never resurrect a signed-out session or write PHI after sign-out. Call `viewer.clear()` on `401` expiry. Refuse to send `HttpService.create()` when `#token()` is `undefined`.
   - `src/lib/tour.svelte.ts` & `src/routes/service/+page.svelte`: Use distinct `source.kind` (`'tour'` vs `'service'`) so real patient records can never render inside `/tour/` and tour records never render inside `/service/`. Add a confirmation step before `DELETE /fhir/Bundle/{id}` on `/service/`, disable re-saving an already-saved document, and update `footer.privacy` when on `/service/`.
   - *Accept when:* Unit tests prove an in-flight `refreshSession()` resolving after `signOut()` leaves `remote.signedIn === false`; `http://` discovery endpoints are rejected in production; real records on Home never appear on `/tour/`.

3. **All Readers — Context-Aware Reference Resolution, Clinical Safety Fixes & Crash Guards**
   - **Reference resolution (`bundle.ts`, `Document.swift`, `BundleIndex.kt`, `store.rs`):** Carry referring entry's `fullUrl` base; never fall back from a non-matching absolute URL to `Type/id`; check `meta.versionId` on `/_history/`; support iOS `fullUrl` `Type/id` extraction and `/_history/` stripping.
   - **Mobile Blood Pressure (`Document.swift`, `EntryReader.kt`):** Support `Observation.component`, `valueRange`, `valueRatio`, and `dataAbsentReason` on both iOS and Android (verify `140 / 80 mmHg` renders in `bundle-ips-all-sections.json`).
   - **Allergies, Panels & Absent States:**
     - Web `models.ts:807-808`: Never overwrite `entered-in-error`/`cancelled`/`preliminary`/`amended` on panel Observations.
     - Web `models.ts:297-305`: Pair each reaction manifestation with its own severity (or take max severity `severe > moderate > mild`).
     - iOS `Document.swift:112`: Prefer `system == "http://loinc.org"` for section codes; do not match non-LOINC codes to `SectionKey`.
     - iOS `Document.swift:98-101`, Android `SummaryReader.kt:47-50`, Web `pdf.ts:204-211`: Exclude `refuted`, `entered-in-error`, `inactive`, `resolved`, and `absent` allergies from high-criticality danger banners/PDF.
     - All 3 readers: Never mark a section `none-known` if `unresolved > 0` or if the absent resource is `refuted`/`entered-in-error`; replace Kotlin's `!!` on `emptyReason` (`SummaryReader.kt:112`).
   - **Crash guards:** Add `visited` cycle detection to `Observation.hasMember` and `PractitionerRole` on Web/Android, and a max nesting depth (e.g., 128) to Swift's `JSON.swift`.
   - **Uncommitted WIP completion:** Fix `Viewer.svelte:32` (`formatCalendarDate`), `parseText()` `maxBytes`, `loadExample()` network errors, and `formatAge()` newborn/local-calendar handling before committing the working tree.

4. **Mobile Storage & Contents Safety (iOS & Android)**
   - **Android `EncryptedStore.kt` & `AppViewModel.kt`:** Narrow corruption catches to `AEADBadTagException` + explicit format-header exception; treat `ProviderException` / transient Keystore errors as `StoreUnavailable` (and `KeyPermanentlyInvalidatedException` per spec); defer file deletion until after full `load()` succeeds; skip rewriting already-saved summary files; move Compose `mutableStateOf` updates to `Dispatchers.Main`; preserve `ShareFiles.Prepared` across config changes and avoid premature deletion.
   - **iOS `EncryptedStore.swift`, `SummaryViewController.swift`, `SummaryPDF.swift`:** Check `index.sealed` existence before `prepareDirectory()` in `load()`; verify backup exclusion in `Application Support` on a signed iOS device; disambiguate duplicate section keys in M-VIEW-8 Contents (`"\(key)-\(index)"`) and add a non-blank fallback if `InternationalPatientSummary` throws; fix iOS PDF unresolved entries, Alerts-before-Allergies ordering, and narrative-section trimming; delete dead `ShareFile`; verify App Store `ITSAppUsesNonExemptEncryption` with legal/compliance.

### P1 — High-Priority Fixes (Live Website, Legal, Cross-Platform Parity)

5. **Fix Live Website Defects Immediately (`international-patient-summary.github.io/`)**
   - Run `pnpm run sync:lily` to update all 63 stale CSS themes and add the 2 missing high-contrast themes (`dark-high-contrast.css`, `light-high-contrast.css`); add a `sync:lily` drift check to `site-check.yml`.
   - Fix `src/lib/locales.js:152` (`LANGUAGE_ALIASES = { no: 'nb', nn: 'nb' }`).
   - Fix `src/lib/search.js:37-42` to highlight against plain text (single-pass token/regex match before HTML escaping) so `<mark>` and HTML entities can never be corrupted.
   - Add a CSP to `vite.config.js`, filter unsafe URL schemes / raw HTML in `markdown.js`, fix `BASE_PATH` hardcoded paths, and add `LICENSE.md` + fix `package.json` `"license"` field.
   - Reconcile the two sitemap systems: either fold `hreflang` generation (with `DEFAULT_LOCALE = 'en-001'`, Google-valid `hreflang` codes, and proper attribute escaping) into `international-patient-summary.github.io/scripts/build-sitemap.mjs` and remove root `tools/gen_sitemap.py` + `sitemap.xml` + `sitemaps/`, or wire `gen_sitemap.py` into the site build output.

6. **Fix Legal/License Copy & Narrative/Export Parity**
   - Fix `spec/licenses/index.md:45-48` to accurately describe `CC-BY-SA-4.0` (commercial use permitted, ShareAlike required).
   - Remove `https:` from `SAFE_IMG` in `narrative.ts:74`, enable `SANITIZE_NAMED_PROPS: true` (or remove `name`), strip `<script>`/`<style>` before `narrativeToText()`, and guard `ExportMenu.svelte:78` against logging clinical input.
   - Align `BODY_LIMIT` (`10 MiB` vs `10 MB`) and subpath `Bundle.link.next` handling across backend and frontend specs/code.
   - Preserve exact FHIR decimal lexemes on web JSON/YAML export and backend storage (`serde_json` `arbitrary_precision` or raw-bytes/lexeme preservation).
   - Bring Android `EntryReader.kt` and iOS `Document.swift` to clinical-detail parity (reference ranges, reaction severity/type, multiple manifestations, `emptyReason`, deceased-patient age suppression, Android kebab-case Lily keys, Android PDF non-ISO date sorting).

### P2 — Release Engineering, Supply Chain, CI & Documentation Hygiene

7. **Enforce Supply-Chain & Reproducible Builds in Repo Config**
   - Pin `LilyDesignSystem/lily-design-system` to an explicit reviewed commit SHA/tag in `ios-check.yml`, `android-check.yml`, and mobile build docs; support `-Plily.dir` or SPM override cleanly.
   - Pin all GitHub Actions across all 9 workflows to 40-char commit SHAs and pin container base images in `Containerfile` by SHA256 digest.
   - Add `minimumReleaseAge: 2880` to both `pnpm-workspace.yaml` files; document/configure Cargo publish-age enforcement in CI; add `/international-patient-summary.github.io` `github-actions` to `.github/dependabot.yml`.
   - Fix `service-check.yml` MSRV job to pass `RUSTUP_TOOLCHAIN=1.98` (and log `rustc --version`) and trigger on `rust-toolchain.toml`; fix root `Makefile` to invoke `bin/test-minimum-supported-rust-version`.
   - Harden `publish-site.yml` (pin GitHub's published SSH host keys instead of `ssh-keyscan`) and `bin/publish` (reject unknown CLI flags, verify `main`, check `locales/` sync, run build verification). Trigger `site-check.yml` on `main` pushes touching `locales/**` or `international-patient-summary.github.io/**`.
   - Fix `ips-service check` to validate auth configuration, set `DB_STATEMENT_TIMEOUT_MS`, add `ips_access_log (at)` index, and replace `saturating_add` with `checked_add` in `routes.rs:166`.

8. **Refresh Documentation, Agent Maps & AI Skills**
   - Update `README.md` (remove "in memory only" for mobile; add Gradle to Dependabot list), `AGENTS.md`, `llms.txt`, `llms.json` (127 locales, Axa 0.23.x, `/service/`, `M-VIEW-8`, `tests/main/*`, `skills/`), and platform specs (`spec/android.md`, `spec/ios.md`, service `spec/index.md`).
   - Update `skills/international-patient-summary-maintainer-skill/SKILL.md` (fix broken script name, remove session-specific working-tree note on line 59) and `skills/international-patient-summary-skill/SKILL.md` (reflect OIDC/service upload, `localStorage` preferences, `sessionStorage` PKCE, `10 MiB`).

### P3 — Product & Governance Decisions Required

9. **Record-Level Authorization & Retention/Restore Policy (Service P3-T4, P3-T6, P5-T2):** Decide ownership/entitlement model (patient-owned vs clinician/tenant-scoped, break-glass rules, revocation, schema migration for existing rows), retention/erasure semantics, and run a documented backup/restore drill verifying audit-trail continuity without clinical data in logs.
10. **Clinical Language Review & Invalidation (`translations.py`, M-I18N-2):** Store the reviewed English source hash alongside each translation so any English edit automatically resets `state` to `needs_review`; add stray-`%` validation; complete clinician review + VoiceOver/TalkBack verification for every language claimed at mobile launch.
11. **Patient Grouping & Deletion UX (IPS-10):** Require full `YYYY-MM-DD` dates for demographic-only grouping, guard against placeholder/conflicting same-system identifiers, and display the exact record count and dates inside `"Forget this person"` confirmation dialogs.
12. **Shared Cross-Platform Adversarial Conformance Suite:** Maintain one repository-level set of fictional adversarial FHIR fixtures (multi-server `Patient/7`, multi-component Blood Pressure, multi-severity allergy reactions, scoped negation + unresolved reference, `refuted`/`entered-in-error` allergies & panels, cyclic `hasMember`, duplicate sections, impossible dates, high-precision decimals, `"entry": {"0": ...}`) with **independently authored expected assertions** run by Web, iOS, Android, and Service CI.

---

## Part 5 — High-Priority Fixes Applied & Post-Fix Verification (2026-11-30)

The following high-priority issues identified above were remediated directly in the working tree (uncommitted, per `AGENTS.md`):

### 5.1 Backend Service (`international-patient-summary-service-with-axum/`)
- **Stored DoS #1 & S-API-2 parity (`src/ips.rs`):** Replaced `bundle.pointer("/entry/0/resource")` with explicit `as_array()` indexing so `"entry": {"0": ...}` is refused (`no_composition`); added `ips::contains_nul()` and rejected JSON NUL characters with HTTP `400` in `src/routes.rs` instead of Postgres `22P05` (`500`).
- **Stored DoS #2, SQL wildcard & OOM protection (`src/store.rs`):** Replaced unescaped `LIKE '%/' || c.reference` with exact non-wildcard suffix matching + context-aware Composition `fullUrl` base matching + `/_history/` stripping + `resourceType = 'Patient'` guard; guarded `jsonb_typeof` and byte lengths on projected `title` (4 KiB), `date` (64 B), and `name` (8 KiB); split `store::list` into two static SQL statements (`after: None` vs `after: Some`) so PostgreSQL's generic plan uses `ips_documents_created_at` index seeks.
- **Cursor overflow & checked arithmetic (`src/routes.rs`):** Bounded `Cursor.micros <= 2^53 - 1` (`MAX_CURSOR_MICROS`) to prevent Postgres `interval_mul` `500` overflows; replaced `count.saturating_add(1)` with `count.checked_add(1)` (`RCA-INT-4`).
- **DB `CHECK` constraint & audit index (`migrations/20261130000000_harden_ips_documents_constraint.{up,down}.sql`):** Forward migration hardening `ips_documents_is_document_bundle` against SQL `NULL` bypass (`jsonb_typeof(bundle) = 'object'`, `IS NOT DISTINCT FROM`, `jsonb_typeof(bundle->'entry') = 'array'`) and adding `ips_access_log (at)` index.
- **Dev CORS regression, 10 MiB limit, request timeout & exact decimals (`Cargo.toml`, `src/lib.rs`, `src/ips.rs`, `spec/index.md`):** Enabled `serde_json` `arbitrary_precision` (with unit test proving exact FHIR decimal lexeme preservation), aligned `BODY_LIMIT` to **10 MiB** (`10_485_760` bytes) matching the viewer and both mobile apps, set `cors_origins: Some(&[])` and `request_timeout_seconds: Some(60)` in `defaults()`.
- **`check` CLI auth validation & tests/docs (`src/auth.rs`, `src/main.rs`, `tests/main/{binary,units,auth}.rs`, `spec/index.md`, `llms.json`):** Added pure `auth::validate_env(&environment)` and invoked it in `Command::Check` so `ips-service check` rejects missing/malformed production authentication without touching network or DB; added a `production check` integration assertion in `tests/main/binary.rs`; fixed duplicated `NotPresent` test case in `tests/main/units.rs` to cover `Ok("http://127.0.0.1:1")`; cleaned up temporary PASETO key files in `tests/main/auth.rs`; synced `spec/index.md` and `llms.json` with Axa `0.23.1`, `axa-test 0.14`, `health` CLI, `cargo nextest run`, and `tests/main/*`.

### 5.2 Web Viewer (`international-patient-summary-ui-with-svelte/`)
- **OIDC security (`src/lib/service/oidc.ts`, `oidc.test.ts`):** Enforced HTTPS (or dev literal loopback HTTP) on `issuer`, `authorization_endpoint`, `token_endpoint`, and `end_session_endpoint`; added `redirect: 'error'` and `referrerPolicy: 'no-referrer'`; wrapped `sessionStorage` `JSON.parse` in `try/catch`; decoded `usernameOf()` as UTF-8 (`TextDecoder`) with `id_token` fallback; guarded `expires_in`; handled `?error=` without `state`.
- **Sign-out race & unauthenticated PHI protection (`src/lib/remote.svelte.ts`, `src/lib/service/http-service.ts`, `remote.test.ts`, `http-service.test.ts`):** Added session generation counter + `AbortController` so in-flight token refreshes, reads, lists, and saves cannot resurrect a signed-out session or leak PHI after sign-out; cleared open service documents on `401` expiry; refused calls locally with `401` when no token exists (never transmitting PHI unauthenticated); wrapped `response.json()` and `nextPath()` URL parsing in `try/catch`; fixed `nextPath()` to handle root-relative `/fhir/Bundle?...` pagination links under reverse-proxy subpaths and restrict `next` to `${root.pathname}fhir/Bundle`; added `referrerPolicy: 'no-referrer'`.
- **Tour / Service PHI isolation, privacy copy & delete confirmation (`src/lib/tour.svelte.ts`, `src/lib/fhir/load.ts`, `src/lib/components/SaveToService.svelte`, `src/routes/+layout.svelte`, `src/routes/service/+page.svelte`, `locales/*/messages.yaml`, `e2e/service.spec.ts`, `tour.test.ts`):** Introduced `source.kind = 'tour'` and gated `tour.step` on `viewer.loaded?.source.kind === 'tour'` so real patient records never appear in `/tour/` and tour records never appear in `/service/`; disabled duplicate re-save after success in `SaveToService.svelte`; added localized `footer.servicePrivacy` copy shown on `/service/`; added two-step inline delete confirmation (`Confirm delete` / `Cancel`) across all 4 locales and updated `e2e/service.spec.ts`.
- **Clinical safety, privacy & FHIR/export fidelity (`bundle.ts`, `composition.ts`, `service.ts`, `absent.ts`, `models.ts`, `summary.ts`, `format.ts`, `narrative.ts`, `parse.ts`, `markdown.ts`, `pdf.ts`, `Viewer.svelte`, `ExportMenu.svelte`, `SectionView.svelte`, `vite.config.ts`):**
  - Context-aware FHIR R4 reference resolution (referring entry `fullUrl` base, no mismatched absolute-URL fallback, `meta.versionId` enforcement, and contained `#id` resource lookup) across `bundle.ts`, `composition.ts`, `models.ts`, and `service.ts`.
  - Preserved `entered-in-error`/`cancelled`/`preliminary`/`amended` statuses on multi-component panel `Observation`s; added `visited` cycle guards on `Observation.hasMember` and `PractitionerRole`; resolved `Practitioner`/`Patient`/`RelatedPerson`/`Organization`/`PractitionerRole` performers in `immunizationModel()`.
  - Selected highest reaction severity (`severe > moderate > mild`) across all reactions so severe reactions are never masked by mild ones.
  - Prevented `none-known` classification when unresolved references exist or when absent resources are `refuted`/`entered-in-error`/`inactive`/`resolved`; surfaced scoped absent statements (e.g. `"No known food allergy"`) alongside real clinical entries via `scopedAbsentModels()` in `SectionView.svelte` without polluting the danger box or breaking Markdown snapshots; prevented foreign-system section codes from matching LOINC keys; stopped labeling non-LOINC `generic` sections as `"LOINC <code>"` in `SectionView.svelte`.
  - Fixed `Viewer.svelte` print header to use `formatCalendarDate`; validated FHIR time strings in `formatFhirDate()`; added `asNeededCodeableConcept`, `repeat.when`, `patientInstruction`, and `TIME_UNITS` handling in `summariseDosage()`; fixed `formatAge()` newborn/local-calendar handling (never inventing hours/minutes); threaded `maxBytes` through `parseText()`, retained `rawJson` for lossless FHIR decimal lexeme preservation in both `exportJson()` (`json.ts`) and `exportYaml()` (`yaml.ts` via custom `RawDecimal` tag + `JSON.parse` reviver source, tested in `json.test.ts`, wired through `ExportMenu.svelte`), and capped `assertJsonCompatible()` recursion depth at 128; switched URL body streaming in `load.ts` to fatal UTF-8 decoding (preventing `U+FFFD` size-inflation misreports) and caught `loadExample()` network errors; removed `console.error(error)` from `ExportMenu.svelte`; fixed CommonMark ordered-list escaping (`1\. `) in `markdown.ts`; filtered inactive/refuted/entered-in-error entries from `pdf.ts` danger box and deduplicated `notShown`; hardened `narrative.ts` (removed `https:` from `SAFE_IMG`, prefixed `name` attributes to prevent DOM clobbering, rewrote intra-narrative `#id` links to `#narrative-<id>`, stripped `<script>`/`<style>` in both DOM and non-DOM `narrativeToText()`); switched `vite.config.ts` to `defineConfig(({ command }) => ...)` so dev CSP allows loopback `connect-src`.

### 5.3 Mobile Apps (iOS & Android) & Translations
- **iOS (`IPSKit/Sources/IPSKit/{Check,Document,JSON,Format,People,PDFPlan,EncryptedStore}.swift`, `App/{KeychainKeys,SceneDelegate,SummaryViewController,SummaryPDF}.swift`, `Tests/IPSKitTests/{CheckTests,DocumentTests,PeopleTests,EncryptedStoreTests,FormatTests,FormatEdgeTests}.swift`, `spec/{index,ios}.md`):**
  - Context-aware FHIR R4 reference resolution (with `fullUrl` `Type/id` extraction, `/_history/` version matching, and contained `#id` lookup); LOINC-prioritized section code matching; UTF-8 BOM stripping in `Check.swift` (matching Android & web viewer); full `Document.authors` parity (`Device.deviceName`, `PractitionerRole.organization`, `.display` fallbacks, and cycle-depth guard); Blood Pressure (`Observation.component`), `valueRange`, `valueRatio`, `dataAbsentReason`, `Device.type`, and multi-manifestation/multi-dosage display; excluded `absent`/`inactive`/`resolved`/`refuted`/`entered-in-error` entries from `highCriticalityAllergies`; prevented `noneKnown` over unresolved entries (and updated stale `DocumentTests.swift` assertion + added Blood Pressure, deceased, refuted-allergy, contained-ref, JSON-depth, partial-DOB, and `CorruptedStoreKey` regression tests).
  - Added `Document.isDeceased` and suppressed age display for deceased patients in both `SummaryViewController` and `SummaryPDF`; added `timeZone` support to `ageText()` (passing `.current` in UI/PDF while keeping UTC default for deterministic tests); restricted `formatQuantity()` comparators to valid FHIR `<`, `<=`, `>=`, `>`; required full `YYYY-MM-DD` `birthDate` for demographic-only grouping in `People.swift`; made `PrivacyCoverView` modal for VoiceOver (`accessibilityViewIsModal = true`) with multiline Dynamic Type wrapping in `SceneDelegate.swift`.
  - Capped JSON parser nesting depth at 128; validated time part in `FHIRDate`; hardened `EncryptedStore` & `KeychainKeys` (checked `index.sealed` before `prepareDirectory()`, distinguished confirmed `CorruptedStoreKey` from temporary lock errors, rotated stale Keychain key when `index.sealed` is missing after reinstall); disambiguated duplicate M-VIEW-8 section keys + added non-blank SwiftUI fallback; kept unresolved entries and allowed narrative-only sections to be trimmed in `PDFPlan.swift`; fixed `SummaryPDF` `today: now`, Alerts-before-Allergies ordering, `keepWithNext` heading pagination, RTL BiDi isolates, and unresolved entry rendering in body sections; filled in real assertions in the two empty `ages()` / `ageNeedsAFullDateAndABirthInThePast()` test stubs; synced `spec/index.md` (`M-VIEW-8`) and `spec/ios.md` (`M-STORE-1..5`).
- **Android (`Summary.kt`, `Sections.kt`, `BundleIndex.kt`, `SummaryReader.kt`, `EntryReader.kt`, `Absent.kt`, `People.kt`, `SummaryStore.kt`, `DocumentFiles.kt`, `EncryptedStore.kt`, `KeystoreKeys.kt`, `AppViewModel.kt`, `MainActivity.kt`, `OnePage.kt`, `OnePagePdf.kt`, `SummariesScreen.kt`, `SummaryScreen.kt`, `BundleIndexTest.kt`, `SummaryReaderTest.kt`, `PeopleTest.kt`, `EncryptedStoreTest.kt`, `OnePageTest.kt`, `spec/{index,android}.md`, `AGENTS.md`):**
  - Context-aware FHIR R4 reference resolution (including contained `#id` lookup); Blood Pressure (`Observation.component`), `valueRange`, `valueRatio`, `dataAbsentReason`, `ImmunizationRecommendation` vaccine extraction, `timingPeriod`/`date`/`recordedDate` fallbacks, and allergy reaction severity display; excluded `inactive`/`resolved`/`refuted`/`entered-in-error` from `highCriticalityTexts` and `Absent.kindOfResource`; fixed `emptyReason` `!!` NPE risk, unresolved-before-`NONE_KNOWN` precedence, and `PractitionerRole` cycle guard.
  - Added `PatientInfo.deceased` and suppressed age display for deceased patients in `SummaryScreen.kt` and `OnePagePdf.kt`; required full `YYYY-MM-DD` `birthDate` for demographic-only grouping, switched `People.nameKey` to `NFKD` for width-insensitive parity, and scanned all summaries of a person for `Person.name`/`birthDate` in `SummaryStore.kt` & `SummariesScreen.kt` (matching iOS); guarded `OpenableColumns.SIZE` projection in `DocumentFiles.kt` so quirky external `ContentProvider`s fall back to `IpsCheck.readCapped()`; fixed `MainActivity.onResume()` to use `hasWindowFocus()`, moved `ShareFormat.FILE` disk I/O off the main thread onto `Dispatchers.IO`, and moved `activeShare` onto `AppViewModel` (with cleanup in `onCleared()`) so rotation/fold never leaks plaintext share files.
  - Narrowed `EncryptedStore` corruption wipes to `AEADBadTagException`, `CorruptFormatException`, and `KeyInvalidatedException` (mapped from `KeyPermanentlyInvalidatedException` in `KeystoreKeys.kt`, while keeping `ProviderException`/other `GeneralSecurityException` as `StoreUnavailable`), deferred damaged-file deletion until full load succeeds, skipped rewriting existing summary files, added `ATOMIC_MOVE` fallback, and moved Compose state updates to `viewModelScope.launch`; fixed `OnePage.kt` ISO date sorting & `PdfInfo.withTitle` bounds check; added kebab-case `SectionKey.lilyKey` (matching iOS `Sections.swift`) and disambiguated duplicate M-VIEW-8 keys in `SummaryScreen.kt`; synced `spec/index.md` (`M-VIEW-8`), `spec/android.md`, and `AGENTS.md` (`android.icu.*` note + `M-STORE-1..5`).
- **Translations (`international-patient-summary-app-translations/translations.py`):** Added stray unescaped `%` validation across all 65 languages, fixed Android XML unescaping symmetry, wrapped file I/O in UTF-8 context managers, extended `missing()` to check Android plural categories, and invalidated stale `translated` states to `needs_review` automatically whenever an English source string changes in `generate()`.

### 5.4 Public Website, Sitemaps, Licensing, CI/CD, Scripts & Docs/Skills
- **Public website (`international-patient-summary.github.io/`):** Synced all **65 Lily themes** (refreshing 63 stale CSS files and adding missing `dark-high-contrast.css` and `light-high-contrast.css`); fixed Norwegian alias (`{ no: 'nb', nn: 'nb' }`); fixed single-pass plain-text search snippet highlighting (`search.js`); added URL scheme filtering in `markdown.js`; added hash-based CSP in `vite.config.js`; fixed `BASE_PATH` hardcoded `/` paths in `[locale]/+page.svelte`, `SearchGate.svelte`, and `+layout.svelte` using `$app/paths` `resolve()`; replaced hardcoded English ARIA landmark labels in `+layout.svelte`; added `<link rel="canonical">` and `<link rel="alternate" hreflang="...">` (plus `x-default`) on `[locale]/+page.svelte`, and added `xhtml:link` `hreflang` alternates + `x-default` to deployed `scripts/build-sitemap.mjs`; updated `about/+page.svelte` browser-storage copy to include saved language preference; updated `package.json` SPDX license expression and added `LICENSE.md`.
- **Sitemaps, Licensing, CI/CD, scripts & docs:**
  - Updated `tools/gen_sitemap.py` to `DEFAULT_LOCALE = "en-001"`, normalized `-001` UN M.49 tags for `hreflang`, switched XML attributes to `quoteattr()`, and wrapped file reads in context managers.
  - Corrected legally inaccurate Non-Commercial text for `CC-BY-SA-4.0` in `spec/licenses/index.md`; fixed root `Makefile` MSRV target and `bin/test-minimum-supported-rust-version` grep; hardened `bin/publish` to reject unknown arguments (exit 2) and verify `locales/*/index.md` matches vendored site locales before pushing.
  - Pinned GitHub's official Ed25519 SSH host key in `.github/workflows/publish-site.yml` (replacing unverified `ssh-keyscan`); narrowed top-level `permissions:` to `contents: read` in `international-patient-summary.github.io/.github/workflows/pages.yml` and `international-patient-summary-ui-with-svelte/.github/workflows/ci.yml` (moving `configure-pages` + `pages: write` / `id-token: write` strictly onto `deploy`); fixed `.github/workflows/service-check.yml` MSRV `RUSTUP_TOOLCHAIN=1.98` override and `rust-toolchain.toml` path trigger; updated `.github/workflows/site-check.yml` to run on `main` pushes and verify `sync:lily`; added `/international-patient-summary.github.io` `github-actions` to `.github/dependabot.yml`; updated stale facts in `README.md`, `AGENTS.md`, `llms.txt`, `llms.json`, and both `skills/*/SKILL.md` files.

### 5.5 Post-Fix & Coverage Verification Summary (100% Web Viewer, 99.5%–99.9% Service & Mobile)

| Project | Coverage Tool | Test Suite | Line Coverage | Additional Coverage Metrics |
|---|---|---|---|---|
| **Web Viewer** (`international-patient-summary-ui-with-svelte/`) | Vitest + v8 (`vite.config.ts` threshold raised to `lines: 100`, `statements: 99`, `functions: 99`; synced to `spec/index.md` & `llms.txt`) | **456/456** (38/38 files, full `jsdom`) | **100.00%** (every executable file in `src/lib/` at 100%) | Statements **99.27%**, Functions **99.50%**, Branches **94.38%** |
| **Backend Service** (`international-patient-summary-service-with-axum/`) | `cargo llvm-cov nextest --run-ignored all` (against ephemeral PostgreSQL 18.7) | **52/52** (23 unit + 29 integration incl. all 8 Postgres & CLI tests) | **99.90%** (`src/*.rs`: 978/979; 5/6 files at **100.00%**) | Functions **100.00%** (152/152), Regions **96.90%** (`src/*.rs`) |
| **Android App** (`international-patient-summary-app-with-kotlin/`) | Gradle + JaCoCo (`createDebugUnitTestCoverageReport`) | **188/188** (JVM + Robolectric + Compose UI) | **99.56%** (2,241/2,251; 30/33 source files at **100.00%**) | Instructions **95.95%**, Classes **96.69%**, Methods **94.78%**, Branches **83.19%** |
| **iOS Library** (`international-patient-summary-app-with-swift/IPSKit/`) | Swift Testing + `xcrun llvm-cov` (`swift test --enable-code-coverage`) | **123/123** (17/17 suites) | **99.46%** (1,467/1,475; 8/11 source files at **100.00%**) | Functions **98.11%**, Regions **97.72%** |

Remaining uncovered lines (intentionally kept rather than weakening clinical/defensive guards or faking platform APIs):
- **Backend Service (1 line in `src/*.rs`):** `src/auth.rs:224` — string-literal span inside the `tracing::warn!` macro expansion (attributed alongside `tracing-0.1.44/src/macros.rs:911-912`).
- **Android App (10 lines in JVM/Robolectric):** 8 lines in `OnePagePdf.kt` (`PlatformPdf` wrapping native `android.graphics.pdf.PdfDocument`, which Robolectric stubs as closed and which is covered on-device by instrumented `OnePagePdfTest`), 1 defensive race-condition guard in `SummariesScreen.kt:176` (`if (person == null) forgetting = null`), and 1 Compose compiler-generated closing line in `SummaryScreen.kt:374`.
- **iOS `IPSKit` (8 `llvm-cov` counts):** 6 Swift-synthesized `??` autoclosures across `Document.swift` (2) and `Format.swift` (4) (`llvm-cov show` confirms zero uncovered source lines in both files), 1 `?? []` autoclosure in `EncryptedStore.swift:132`, and 1 defensive CryptoKit guard in `EncryptedStore.swift:201` (`AES.GCM.seal(...).combined == nil`, unreachable with CryptoKit's 12-byte GCM nonce).

Additional full-stack verification:
- **Backend service:** `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, **52/52** unit & Postgres integration tests (`ips.rs`, `lib.rs`, `main.rs`, `routes.rs`, `store.rs` at **100.00%** lines; **100.00%** functions crate-wide), and **Rust 1.98 MSRV build** (`--locked --all-targets`) — **ALL PASS**.
- **Web viewer:** `pnpm run lint`, `pnpm run check` (0 errors, 0 warnings), `pnpm run build`, and `pnpm run test:coverage` (**456/456** tests passing the **100%** line and **99%** statement/function thresholds) — **ALL PASS**.
- **Android app:** `./gradlew createDebugUnitTestCoverageReport assembleDebug lintDebug` (`warningsAsErrors = true`, **188/188** tests; fixed `EncryptedStore.kt` to catch wrapped `KeyInvalidatedException` inside `Cipher.init`, tested `AtomicMoveNotSupportedException` fallback, `KeyPermanentlyInvalidatedException` mapping, `OpenDocument` picker results, and `MainActivity` file & PDF share results; 30/33 source files at **100.00%** lines) — **ALL PASS**.
- **iOS `IPSKit`:** `swift test --enable-code-coverage` (**123/123** tests; simplified EOF loop exit in `DocumentFile.swift`, added unreadable-index store test; 8/11 source files at **100.00%** lines) — **ALL PASS** (`xcodebuild test` simulator UI test run remains for an interactive simulator host).
- **Public website:** `pnpm run lint`, `pnpm run check` (0 errors, 0 warnings), `pnpm run build` (65 themes + 127 locales, verified emitted `<meta http-equiv="content-security-policy">`, `<link rel="canonical">`, `<link rel="alternate" hreflang="x-default">`, and `xhtml:link` alternates in `build/sitemap.xml`) — **ALL PASS**.
- **Translations, shared specs, sitemaps, `AGENTS.md` size & shell scripts:** `translations.py check` (`OK: 65 languages`), `translations.py generate` (zero-diff parity), `translations.py missing` (`nothing missing`), mobile spec §1–§7 byte-for-byte parity, `gen_sitemap.py` dry run (`127 sitemaps`), `locales/*/index.md` sync check, all `AGENTS.md` files under 6 kB (limit: 40 kB), `sh -n bin/publish`, `bash -n bin/test-minimum-supported-rust-version` — **ALL PASS**.

### 5.6 Remaining Items Requiring Owner/Product Decisions or External Runners
1. **Service P3-T4 (record-level access / multi-tenancy)** and **P3-T6 / P5-T2 (retention, erasure & backup/restore drill)**.
2. **Mobile clinical language review (M-I18N-2)** across the 11,115 `needs_review` non-English strings, and **physical iOS/Android release-candidate device checklists** (including signed-device backup exclusion & App Store `ITSAppUsesNonExemptEncryption` review).
3. **Repository-wide supply-chain pinning & sitemap consolidation:** Pinning `LilyDesignSystem/lily-design-system` to an explicit commit SHA in `ios-check.yml`/`android-check.yml`, SHA-pinning GitHub Actions & container base images, adding `minimumReleaseAge: 2880` to `pnpm-workspace.yaml` with network-enabled `pnpm install`, and deciding whether to retire root `tools/gen_sitemap.py` + `sitemaps/` now that `international-patient-summary.github.io/scripts/build-sitemap.mjs` emits full `hreflang` alternates.
