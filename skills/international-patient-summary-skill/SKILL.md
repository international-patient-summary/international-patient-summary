---
name: international-patient-summary-skill
description: Help someone use the International Patient Summary (IPS) projects - the one-page IPS introduction in many locales, the browser viewer (frontend) with its backendless tour, the Rust Axum storage service (backend), and the offline iOS and Android apps - to open, read, export, or share an HL7 FHIR IPS document, or run the viewer and service locally. Use when a user asks how to open an IPS file, what the viewer or apps show or refuse, how to export JSON/YAML/Markdown/PDF, how service sign-in and roles work, or how to run the pieces. Not a medical device; not for changing the repo's code - see international-patient-summary-maintainer-skill.
---

# international-patient-summary-skill - using the IPS projects

The repository holds one family of projects around the **International
Patient Summary (IPS)**, the HL7 FHIR standard for a short, minimal,
specialty-agnostic health record extract meant to travel across borders:

| Project (folder) | What it is |
| --- | --- |
| `locales/<code>/index.md` | One-page IPS introduction in many locales; website <https://international-patient-summary.github.io/> |
| `international-patient-summary-ui-with-svelte/` | Viewer (frontend): Svelte 5, SvelteKit 3, Lily Design System; backendless tour at `/tour/` |
| `international-patient-summary-service-with-axum/` | Service (backend): Rust, Axum, Axa, sqlx, Postgres; stores IPS Bundles, serves FHIR JSON |
| `international-patient-summary-app-with-swift/` | iOS/iPadOS app (Swift, SwiftUI first) |
| `international-patient-summary-app-with-kotlin/` | Android app (Kotlin, Jetpack Compose) |
| `international-patient-summary-app-translations/` | Both apps' translations (65 languages besides US English) |

**Safety.** These are viewing tools, **not medical devices**. They show what a
document says; clinical decisions belong to the clinician reading the source
record. Never use real patient records for testing: use the five published,
fictional IG examples that ship with the viewer and apps.

## The viewer

Input: a FHIR `Bundle` of type `document` whose first entry is a `Composition` (IPS IG 2.0.1, FHIR R4; 1.x tolerated), via file (`.json`, `.yaml`, `.yml`), drag-and-drop, pasted text, an `https://` URL, or a bundled example. It shows a patient banner, a never-collapsed danger box of active allergies and alerts, and every section in Composition order (the three required sections - medications, allergies, problems - always show). Absent data is stated in words: none known, not recorded, information unavailable, section missing. "Document checks" report structural problems (it is not a validator). Export: JSON, YAML, Markdown, and a one-page PDF. Patient documents and OIDC tokens stay in memory only (nothing in cookies or IndexedDB, no patient data in URLs or `localStorage`; `localStorage` holds only theme/text-size/locale preferences, and `sessionStorage` holds only a one-time OIDC PKCE state/verifier during sign-in redirect). Signing in at `/service/` or using **Save to service** explicitly sends documents only to the configured backend service.

Run locally (Node 26, pnpm 11): `cd international-patient-summary-ui-with-svelte && pnpm install && pnpm run dev` (http://localhost:5173). Other commands: `pnpm run build`, `pnpm test`, `pnpm run test:e2e`, `pnpm run check`, `pnpm run lint`.

## The service

Stores IPS document Bundles in Postgres and serves them as FHIR JSON so the viewer can open one by URL. Every `/fhir` request needs a bearer token from Keycloak or a PASETO issuer; `/_health/*` needs none. Roles by the caller's `access` attribute: `read` (`ips-reader`) reads; `write` (`ips-writer`) reads and stores; `admin` (`ips-admin`) also deletes; anything else gets 403. Every create, read, delete is written to an access log (subject and issuer only, never names or documents). With no authenticator it refuses to start outside `development`/`test`.

Quick start (Rust, Postgres 16+): `cd international-patient-summary-service-with-axum && podman compose up -d && cp .env.example .env && set -a && . ./.env && set +a && cargo run -- start` (http://localhost:1241). Also `cargo run -- check | health [--ready] | db migrate | db status`. A `Containerfile` builds the image. Development Keycloak: `podman compose --profile keycloak up -d` (realm `ips`, users `reader`/`writer`/`admin`, password equals name; development only).

## The mobile apps

Open a summary from a file or the clipboard; try **Load examples**, then open **Martha DeLarosa** to see the penicillin allergy alert at the top. Summaries are saved on the device only, encrypted, excluded from backups, with no account and no network requests; a summary leaves only via **Share**. Both READMEs have sections: Open a summary, Read, Share, Families and carers, Privacy, Languages and accessibility, When a document is refused (for example files over 10 MiB), FAQ. Build/test commands are in each README's "For developers".

## Troubleshooting

- *Document refused or incomplete:* read the viewer's Document checks and the app's refusal message; the apps check documents exactly as the service does (same IPS check, order, codes, pointers).
- *Viewer cannot reach the service:* production needs HTTPS; only the dev server allows `http://localhost`; set `VITE_IPS_*` at build time and `CORS_ALLOWED_ORIGINS` on the service.
- *Service exits at start in production:* configure Keycloak (`IPS_KEYCLOAK_URL`, `IPS_KEYCLOAK_REALM`, `IPS_KEYCLOAK_AUDIENCES`) or a PASETO key set, TLS to Postgres, and `DB_URL_FILE`.
- *Another language:* the site, viewer, and apps follow browser/OS language; `locales/<code>/` holds the introduction.
- The root `README.md` still says "work in progress"; the viewer and service versions are 0.1.0, and the mobile apps are in a pre-release readiness phase (see `plan.md`, `tasks.md`).
