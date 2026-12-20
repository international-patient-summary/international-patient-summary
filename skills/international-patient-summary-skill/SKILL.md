---
name: international-patient-summary-skill
description: Help someone use the International Patient Summary (IPS) projects - the one-page IPS introduction in 127 locales, the browser viewer (frontend) with in-memory editing and its backendless tour, the Rust Axum storage service (backend), and the offline iOS and Android apps - to open, read, edit in memory, export, or share an HL7 FHIR IPS document, or run the viewer and service locally. Use when a user asks how to open an IPS file, what the viewer or apps show or refuse, how to export JSON/YAML/Markdown/PDF, how the service's access key works, or how to run the pieces. Not a medical device; not for changing the repo's code - see international-patient-summary-maintainer-skill.
---

# international-patient-summary-skill - using the IPS projects

The repository holds one family of projects around the **International
Patient Summary (IPS)**, the HL7 FHIR standard for a short, minimal,
specialty-agnostic health record extract meant to travel across borders:

| Project (folder) | What it is |
| --- | --- |
| `locales/<code>/index.md` | One-page IPS introduction in 127 locales; website <https://international-patient-summary.github.io/> (per-locale search indexes, Schema.org JSON-LD) |
| `international-patient-summary-ui-with-svelte/` | Viewer (frontend): Svelte 5, SvelteKit 3, Lily Design System; in-memory editing (patient details, allergies, problems, medication statements) and backendless tour at `/tour/` |
| `international-patient-summary-service-with-axum/` | Service (backend): Rust 1.98+ (pinned 1.100.1), Axum 0.8, Axa 0.27, sqlx 0.9, Postgres 19; stores IPS Bundles, serves FHIR JSON |
| `international-patient-summary-app-with-swift/` | iOS/iPadOS app (Swift, SwiftUI first) |
| `international-patient-summary-app-with-kotlin/` | Android app (Kotlin, Jetpack Compose) |
| `international-patient-summary-app-translations/` | Both apps' translations (65 languages besides US English) |

**Safety.** These are viewing tools (plus experimental in-memory editing in the web viewer, awaiting clinical-safety review), **not medical devices**. They show what a
document says; clinical decisions belong to the clinician reading the source
record. Never use real patient records for testing: use the five published,
fictional IG examples that ship with the viewer and apps.

## The viewer

Input: a FHIR `Bundle` of type `document` whose first entry is a `Composition` (IPS IG 2.0.1, FHIR R4; 1.x tolerated), via file (`.json`, `.yaml`, `.yml`), drag-and-drop, pasted text, an `https://` URL, or a bundled example. It shows a patient banner, a never-collapsed danger box of active allergies and alerts, and every section in Composition order (the three required sections - medications, allergies, problems - always show). absent data is stated in words: none known, not recorded, information unavailable, section missing. "Document checks" report structural problems (it is not a validator). In the viewer, you can edit patient details (spec §6.11) and allergies, problems, and medication statements (spec §6.12) in a copy held in memory; edited entries are marked `PATAST` (stated by the patient), drop non-matching codes, strip any signature, get a new Bundle id, and note the change in the section text. Export: JSON, YAML, Markdown, and a one-page PDF. Patient documents and the service's access key stay in memory only (nothing in cookies or IndexedDB, no patient data in URLs; `localStorage` holds only theme/text-size/locale preferences). The tour at `/tour/` signs in with the public key `example`. Giving your key at `/service/` or using **Save to service** sends documents only to your own service.

Run locally (Node 26, pnpm 11): `cd international-patient-summary-ui-with-svelte && pnpm install && pnpm run dev` (http://localhost:5173). Other commands: `pnpm run build`, `pnpm test`, `pnpm run test:e2e`, `pnpm run check`, `pnpm run lint`.

## The service

A personal store for one person on their own computer: it keeps IPS document Bundles in Postgres and serves them as FHIR JSON. It listens only on loopback, so a phone or another computer cannot reach it. Every `/fhir` request needs the one access key (`Authorization: Bearer ips_…`); `/_health/*` needs none. There are no users or roles. Every create, read, delete is written to an access log (the key's id, never names or documents).

Quick start (Rust, Postgres 19): `cd international-patient-summary-service-with-axum && podman compose up -d && cp .env.example .env && set -a && . ./.env && set +a && cargo run -- db migrate && cargo run -- task key-new && cargo run -- start` (http://localhost:1241). `task key-new` prints the key once and replaces any earlier one; `task key-revoke` removes it. Also `cargo run -- check | health [--ready] | db status`. For real records, follow the service's `deployment.md`.

## The mobile apps

Open a summary from a file or the clipboard; try **Load examples**, then open **Martha DeLarosa** to see the penicillin allergy alert at the top. Summaries are saved on the device only, encrypted, excluded from backups, with no account and no network requests; a summary leaves only via **Share**. Both READMEs have sections: Open a summary, Read, Share, Families and carers, Privacy, Languages and accessibility, When a document is refused (for example files over 10 MiB), FAQ. Build/test commands are in each README's "For developers".

## Troubleshooting

- *Document refused or incomplete:* read the viewer's Document checks and the app's refusal message; the apps check documents exactly as the service does (same IPS check, order, codes, pointers).
- *Viewer cannot reach the service:* both run on the same computer; build the viewer with `VITE_IPS_SERVICE_URL=http://localhost:1241` (the dev server needs no setting) and set the service's `CORS_ALLOWED_ORIGINS` to the viewer's origin.
- *Access key refused:* only the newest key works; make another with `task key-new`. *Service will not start:* `BINDING` must be a loopback address.
- *Another language:* the site, viewer, and apps follow browser/OS language; `locales/<code>/` holds the introduction.
- The root `README.md` still says "work in progress"; the viewer and service versions are 0.1.0, and the mobile apps are in a pre-release readiness phase (see `plan.md`, `tasks.md`).
