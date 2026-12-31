# international-patient-summary.github.io

The website for **[International Patient Summary](https://github.com/international-patient-summary/international-patient-summary)**: a one-page introduction to the International Patient Summary (IPS), the worldwide standard for sharing key health data across borders.

Published at <https://international-patient-summary.github.io/>.

## How it works

A [SvelteKit](https://svelte.dev/docs/kit) site built with [adapter-static](https://svelte.dev/docs/kit/adapter-static). Every page is prerendered to plain HTML at build time, so GitHub Pages serves files and nothing else: no server, no database, no tracking.

The content is Markdown written in the main repository as `locales/<code>/index.md`. It is **vendored** into `content/locales/<code>/index.md`, so a fresh clone builds on its own. Each locale becomes one page at `/<code>/`.

The interface is built from the [Lily Design System](https://github.com/LilyDesignSystem):

- `@lilydesignsystem/svelte-headless` provides the headless components, such as `Header`, `Footer`, `ArticleLayout`, and `ContentsNav`.
- `@lilydesignsystem/svelte-picker-bar` provides the header row of link, search, theme, language, text size, and share pickers.
- `@lilydesignsystem/themes` provides every Lily default theme, which `pnpm run sync:lily` copies into `static/assets/themes/` so the theme picker can load them by URL.

All three are ordinary npm dependencies. Only the theme stylesheets are vendored.

Search uses the same locale preferences to choose indexes and rank results. For
example, a browser requesting `fil-PH` gets `tl-001` matches ahead of English.
Both / and /index.html accept search queries. Latin accents are optional in
searches. Results keep the original spelling and use the language and reading
direction of each page. URLs read left to right. Lists of languages (marked
`data-search-skip`) are not indexed, so a language name does not match every page.

A page's summary, also its meta description, is its first paragraph. A last
sentence that only introduces a list (it ends with a colon) is left out. Thai ends
a sentence with no punctuation, so its pages put that sentence on its own line.

The final two headings are localized. Pages that previously used English
headings keep the old references and further-reading anchors for bookmarks.

## Test coverage

`pnpm run check` type-checks everything under `src/`, JavaScript included
(`jsconfig.json`: `checkJs`, with null checks but not full `strict`).

`pnpm test` requires 98% line coverage and checks `site.lcov` against
every JavaScript file under `src/lib/`. The tests supply Vite's raw Markdown
glob to the server module and render the vendored pages under Node.

## Develop

Requires Node.js 26 or later and pnpm 11 (`packageManager` pins pnpm 11.29.1).

pnpm enforces a minimum release age for new package versions. `pnpm-workspace.yaml` exempts every `@lilydesignsystem` package in `minimumReleaseAgeExclude` (the owner's decision, 2026-12-18); the policy stays on for every other package.

```sh
make install     # pnpm install --frozen-lockfile
make dev         # pnpm run dev
```

## Tasks

Run `make help` for the full list.

| Make                | pnpm                    | What it does                                                                                                                       |
| ------------------- | ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `make sync`         | `pnpm run sync`         | Vendor content and Lily themes                                                                                                     |
| `make sync-content` | `pnpm run sync:content` | Copy `../locales/*/index.md` into `content/`                                                                                       |
| `make sync-lily`    | `pnpm run sync:lily`    | Copy Lily themes into `static/assets/themes/`                                                                                      |
| `make build`        | `pnpm run build`        | Prerender into `build/`, then write `search-index.json` + `search-index/<locale>.json`, `llms.txt`, `llms.json`, and `sitemap.xml` |
| `make preview`      | `pnpm run preview`      | Serve the built site                                                                                                               |
| `make lint`         | `pnpm run lint`         | Prettier check, then ESLint                                                                                                        |
| `make format`       | `pnpm run format`       | Rewrite files with Prettier                                                                                                        |
| `make check`        | `pnpm run check`        | svelte-check                                                                                                                       |
| `make test`         |                         | Lint, check, build, test, and test in a browser (once: `pnpm exec playwright install chromium`)                                    |
| `make publish`      |                         | Push this folder to the site repository                                                                                            |

`sync:content` reads the parent directory by default. Point it elsewhere with `SOURCE`:

```sh
SOURCE=/path/to/international-patient-summary pnpm run sync:content
```

Files under `content/` and `static/assets/themes/` are generated. Change them upstream, then re-sync.

## Layout

```
bin/sync-content.mjs     vendor ../locales/*/index.md into content/
bin/vendor-lily.mjs      vendor theme stylesheets from @lilydesignsystem/themes
content/                 vendored Markdown (generated; do not edit)
scripts/                 post-build: search index, llms.txt/json, sitemap (one page per
                         text: a regional copy names its -001 page as canonical)
e2e/                     browser tests of the built site (Playwright): where visitors land, section links, axe
src/lib/site.js          site name, URLs, repository links
src/lib/locales.js       locale labels and browser-language matching
src/lib/i18n.js          interface strings, with English fallback
src/lib/markdown.js      Markdown -> HTML with heading ids
src/lib/server/          content access (server-only, build time)
src/lib/faq.js           the About page's questions and answers, shown and marked up from here
src/lib/schema.js        Schema.org JSON-LD builders: only what a page shows
src/lib/JsonLd.svelte    head injector for safely serialized JSON-LD
src/lib/search.js        locale selection and client-side search scoring
src/lib/SearchGate.svelte  search results for /?<query>, loading per-locale indexes first and falling back across canonical locales
src/routes/              home, /<locale>/, /about/, error page
static/assets/style.css  the site's own styling; Lily ships none
static/assets/themes/    vendored Lily themes
```

## Publish

This folder lives inside the main repository, which is the source of truth. It is published to its own repository, `international-patient-summary/international-patient-summary.github.io`, as a `git subtree split`:

- **By hand:** From the `main` branch, run `make publish` (or `../bin/publish`). Add `--dry-run` to check first. It refuses uncommitted changes under this folder or `locales/`.
- **Automatically:** the main repository's `.github/workflows/publish-site.yml` runs the same split on every push to `main` that changes this folder or `locales/`, after the `site-check` checks pass.

The site repository's `.github/workflows/pages.yml` then lints, type-checks, builds, runs `pnpm test` (the browser tests run in `site-check`), and deploys to GitHub Pages. In that repository's settings, set **Pages → Source** to **GitHub Actions**. Pull requests run the same checks without deploying.

The configuration follows the SvelteKit guidance for [GitHub Pages](https://svelte.dev/docs/kit/adapter-static#GitHub-Pages):

- **`fallback: '404.html'`** gives GitHub Pages this site's own 404 page.
- **`static/.nojekyll`** stops Jekyll from hiding `_app/`.
- **`paths.base`** stays empty, because a repository named `<org>.github.io` is served from the domain root. To deploy under a subpath, run `BASE_PATH=/some-subpath pnpm run build`.
