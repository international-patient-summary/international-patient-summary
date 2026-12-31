# Locales

How the one-page introduction to the International Patient Summary is kept in many
locales, and how the website serves them. The viewer and the mobile apps translate
their own interfaces separately; see [Other projects](#other-projects).

## Content

1. Each locale is one folder, `locales/<code>/`, holding:
   - `index.md`: the page, in full, in that language and its own script.
   - `README.md`: a symbolic link to `index.md`.
   - `.locale-peer-id`: 32 lowercase hexadecimal digits and a newline, the same in
     every locale. It marks the pages as versions of one another. No code reads it.
   - `sitemap.xml`: that locale's address on the website. No code reads it; the
     website's build writes its own.
2. A code is lowercase: a language and a region, such as `fr-ca`. The region `001`
   means the world, so `fr-001` is general French. `en-gb-oxendict` is British English
   with Oxford spelling.
3. A regional page may repeat the general page word for word, or have its own text.
4. Headings, tables, numbered references and links match across locales. Codes, such as
   LOINC's, and the names of standards and organisations are never translated.
   Localize the last two headings, References and Further reading. Pages
   that used to show them in English keep `#references` and `#further-reading`
   anchors for existing bookmarks alongside the localized headings.
5. A change of fact is made in every locale in the same commit. Treat a translation as
   unreviewed until a fluent speaker has checked it.

## English spelling

- `en-us`: American throughout: organization, license, program, canceled, analog.
- `en-gb`: British throughout: organise, colour, centre, defence, licence, programme,
  modelled, cancelled, analogue, maths.
- `en-gb-oxendict`: as `en-gb`, with Oxford's `-ize`: organize, realize, optimize.
  Words in `-yse`, such as analyse, keep their `s`.
- Proper names keep their own spelling in every locale.

## Website

1. `pnpm run sync:content` copies each `index.md` into the website's `content/locales/`.
   Publish the website subtree only from the checked-out `main` branch.
   The copies are not edited. `site-check` and `bin/publish` fail if they are stale.
2. Each locale is one page at `/<code>/`. The home page and `/about/` have no locale and
   are marked as English.
3. Every locale has a label in its own language in `LOCALE_LABELS` (`src/lib/locales.js`).
   The site frame's words come from `src/lib/i18n.js` and the headline from
   `src/lib/hero.js`, each by language, falling back to English.
4. The page's `lang` and `dir` follow its address, not a saved choice. Arabic, Hebrew,
   Persian and Urdu run right to left.
5. A first visit to the home page goes to the page that best matches the browser's
   languages (`matchLocale`): the exact locale, then the general page. A Traditional
   Chinese tag, by script or region, means `zh-tw`.
6. Pages with the same text name one of them as canonical (`canonicalLocale`): the `-001`
   page, or the first by code if there is none. The main `sitemap.xml` lists only
   canonical pages. Every page still lists every locale as an `hreflang` alternate, with
   `en-001` as the default.
7. Search indexes the entire introduction in every locale, including its last reference.
   Both `/` and `/index.html` accept queries and keep the English search page.
   Match Latin letters with or without accents. Highlight the original spelling
   in escaped text without splitting NFC-expanded characters or surrogate pairs.
   Use each result's own language and direction for the title
   and snippet, and show its URL from left to right. Lists of language names are
   not indexed.
8. A page's summary and meta description are the first paragraph, without a last
   sentence that only introduces a list. Thai has no full stop, so the Thai pages
   put a line break before that sentence.

`scripts/test-site.mjs` tests points 4 to 8. The browser tests in
`e2e/site.spec.js` check the home filename and Arabic search results.

## Adding a locale

1. Add `locales/<code>/` with the four files above. Copy `.locale-peer-id` unchanged.
2. Add its label to `LOCALE_LABELS`, and its language to the frame's words and headline.
3. In the website's folder, run `pnpm run sync:content`, then lint, check, build and test.

## Other projects

- The viewer's interface has four locales: [its spec](../../international-patient-summary-ui-with-svelte/spec/index.md), §4.3.
- Both mobile apps' interfaces have 65 languages:
  [international-patient-summary-app-translations](../../international-patient-summary-app-translations/README.md).

[locales.tsv](locales.tsv) lists languages with their own names and English names, for
reference. No code reads it, and it does not list every language above.

## Why these locales

The owner’s reasons for the locales chosen so far. A locale can appear more than once.

Where I live:

- en-gb English - Great Britain
- cy-gb Welsh - Great Britain

Worldwide top 3 order by count:

- en-us English - United States
- zh-cn Chinese - China
- hi-in Hindi - India

United Nations working languages:

- en-us English - United States
- zh-cn Chinese - China
- es-es Spanish - Spain
- fr-fr French - France
- ar-eg Arabic - Egypt
- ru-ru Russian - Russia

Association of Southeast Asian Nations (ASEAN) working language:

- en-001 English

African Union working languages:

- ar-eg Arabic - Egypt
- en-us English - United States
- fr-fr French - France
- es-es Spanish - Spain
- pt-pt Portuguese - Portugal
- sw-tz Swahili - Tanzania

Worldwide by country population:

- id-id Indonesian - Indonesia
- pt-br Portuguese - Brazil
- es-mx Spanish - Mexico

European Union top 3:

- de-de German - Germany
- fr-fr French - France
- it-it Italian - Italy

APAC top 3:

- id-id Indonesian - Indonesia
- ja-jp Japanese - Japan
- vi-vn Vietnamese - Vietnam

Nordic top 3:

- sv-se Swedish - Sweden
- da-dk Danish - Denmark
- fi-fi Finnish - Finland

Public value top 3:

- zh-tw Chinese - Taiwan
- ko-kr Korean - South Korea
- nl-nl Dutch - Netherlands

Worldwide top 10 order by count:

- en-us English - United States
- zh-cn Chinese - China
- hi-in Hindi - India
- es-es Spanish - Spain
- fr-fr French - France
- ar-eg Arabic - Egypt
- bn-bd Bengali - Bangladesh
- ru-ru Russian - Russia
- pt-pt Portuguese - Portugal
- ur-001 Urdu (Pakistan)

Public health government leadership recommendations:

- da-dk Danish - Denmark
- et-ee Estonian - Estonia

Nordic countries order by count:

- sv-se Swedish - Sweden
- da-dk Danish - Denmark
- fi-fi Finnish - Finland
- nb-no Norwegian - Norway
- is-is Icelandic - Iceland

Countries that welcomed me:

- vi-vn Vietnamese - Vietnam
- lo-la Lao - Laos
- km-kh Khmer - Cambodia
- th-th Thai - Thailand

Celtic top 3 order by proximity:

- cy-gb Welsh - Wales
- gd-gb Scottish Gaelic - Scotland
- ga-ie Irish - Ireland

North America:

- en-us English - United States
- es-mx Spanish - Mexico
- fr-ca French - Canada

European Union order by speaker count:

- de-de German - Germany
- fr-fr French - France
- it-it Italian - Italy
- es-es Spanish - Spain
- pl-pl Polish - Poland
- ro-ro Romanian - Romania
- nl-nl Dutch - Netherlands
- cs-cz Czech - Czechia
- sv-se Swedish - Sweden
- pt-pt Portuguese - Portugal
- hu-hu Hungarian - Hungary
- de-at German - Austria
- el-gr Greek - Greece
- bg-bg Bulgarian - Bulgaria
- da-dk Danish - Denmark
- fi-fi Finnish - Finland
- sk-sk Slovak - Slovakia
- fr-be French - Belgium
- hr-hr Croatian - Croatia
- lt-lt Lithuanian - Lithuania
- sl-si Slovenian - Slovenia
- lv-lv Latvian - Latvia
- et-ee Estonian - Estonia
- el-cy Greek - Cyprus
- lb-lu Luxembourgish - Luxembourg
- mt-mt Maltese - Malta
- ga-ie Irish - Ireland

More languages with 50M+ speakers in order of count:

- pa-001 ਪੰਜਾਬੀ Punjabi
- mr-001 मराठी Marathi
- te-001 తెలుగు Telugu
- ha-001 Harshen Hausa — Hausa
- ta-001 தமிழ் Tamil
- fa-001 فارسی Persian
- jv-001 Basa Jawa Javanese
- gu-001 ગુજરાતી Gujarati
- bh-001 भोजपुरी Bhojpuri

Suppressed languages:

- cy-gb Cymraeg Welsh
- eu-001 Euskara Basque
