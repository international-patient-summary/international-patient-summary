# Where patient data goes

This is a personal tool: one person, on their own phone or computer, keeping their own
summaries and, if they choose, family members'.

A factual map of what each project does with a patient summary, drawn from each
project's specification, which governs if the two ever differ. It is **not a privacy
statement**: that is a promise by whoever runs a copy, naming them, their legal basis,
their retention periods and who to contact, and none of that is decided here.

## At a glance

| Project     | Holds patient data     | Sends it                                    |
| ----------- | ---------------------- | ------------------------------------------- |
| Website     | None                   | None                                        |
| Web viewer  | In the tab's memory    | Only to the person's own service            |
| Service     | In Postgres            | Only to the holder of the access key        |
| iOS app     | On the device, sealed  | Only when the person shares                 |
| Android app | On the device, sealed  | Only when the person shares                 |

## Website

Static pages: the introduction, no patient data.

- The browser keeps the reader's language, theme and text size (`localStorage`).
- Search runs in the browser over an index fetched from the site.
- Share links go to other companies' sites, with the page's address and title, only
  when the reader chooses one.
- Whoever hosts the pages sees each visitor's requests (GitHub Pages for the
  published copy).

## Web viewer

**In:** a file, pasted text, a bundled fictional example, a web address the person
types, or a service. Fetching a web address tells that server the request and the
visitor's network address; the viewer sends no credentials and caches nothing.
Full documents must have paired surrogates and at most 127 nested containers.
The same limits apply to expanded YAML.

**Kept:** the open document, in memory only, with any patient details and entries the person edits;
closing or reloading loses it. The save confirmation uses a weak reference so
it cannot keep the closed document alive. The browser
keeps only the language, theme and text size (`localStorage`). The service's access key
stays in memory (a password manager may keep it, if the person lets it).

**Out:**

- Downloads (JSON, YAML, Markdown, PDF) and printing, when asked. The files are then
  outside the viewer's control. Markdown and PDF include nested result ranges
  and patient attribution, including marked statements of absence. They include interpretations and ranges,
  consent decisions and exceptions, and vaccine forecast statuses.
  Both label condition onset and end and allergy onset,
  including ages, ranges, periods and text. Both exports show document status and missing
  links, including links inside reports and panels. Date and time results
  keep their precision and offsets. PDF fitting keeps current medicines in every section.
  Both include narrative text from sections without entry references.
  Allergy corrections keep a substance supplied only by a reaction unless
  the person explicitly renames the allergy.
  The PDF names any body narrative omitted for space and always keeps
  the text of alerts and allergies without entries.
  Both formats keep type labels on identifiers even without a system.
  A named inline medicine never picks up a competing reference's form or strength.
- To the person's own service, on their own computer, only once its access key is
  given, and only to store, list, open or delete. A write timeout prompts
  one list refresh to check the outcome. The viewer never repeats the write automatically.
- Share shares the app's address, never a document.
- A document's narrative cannot load remote images; a link in it is followed only if
  the person clicks it.

The backendless tour uses published fictional examples and sends nothing.
Its list follows the service's field limits, with the full examples kept in memory.
Reset and sign-out discard pending results and stop further example requests
from the old session.

## Service

**In:** documents and requests from whoever holds the access key.
The service and in-memory tour reject NUL in decoded keys or values and
check the size again after assigning the document id.

**Kept:**

- `ips_documents`: the whole document. The service does not encrypt it.
- `ips_access_log`: the id of the access key, action, document id, status and time. No
  document content, name or key.
- `ips_access_key`: the key's id and a hash of its secret.
- Logs: document ids, never content, names or identifiers.
- Whatever the operator backs up.

**Out:** documents, and a list with each one's title, date and subject, only to whoever
holds the access key, and only on the same computer: it listens on loopback and makes
no other outbound connection. The list omits oversized titles, dates, patient
name arrays and version ids under S-API-7, and also a subject reference or
patient `fullUrl` over 4,096 bytes and a patient `id` over 64 bytes. A full
read preserves these fields.
The list and readers compare reference targets as written strings. An
ambiguous match for the requested version leaves the patient unnamed.

**Removed:** a delete removes the row. It keeps the access log and does not reach
backups. Nothing expires by itself.

## iOS and Android apps

**In:** a file, a document opened or shared from another app, the clipboard when the
person taps Paste, or a fictional example. New imports follow the same
JSON nesting and surrogate rules as the viewer. Authenticated summaries
from earlier versions can reopen under the former parser limits. Their
original bytes stay intact, so a shared copy may fail a new import.

**Kept:** summaries and relationships, encrypted with a key that never leaves the
device, excluded from backups and device transfer. No account and no network access.
The window is covered when the app leaves the foreground.
Grouping compares identifier system and value as separate fields, independent
of display labels. Name matching with a full birth date folds sharp s and
Greek final sigma consistently. This can change the group shown for a
relationship or confirmed group deletion. It never rewrites a document.

**Out:** only what the person shares: the original file or a one-page PDF, to the app
they choose, through a temporary copy that is deleted afterwards. The PDF keeps
current medicines and their dose in every section. Identifiers use the
same type or system label as on screen. Included entries marked `PATAST`
in their security labels keep the screen's "Stated by the patient" wording,
and linked observations marked `PATAST` keep that wording on the individual
result without attributing their siblings or the parent report.
Included result rows carry
the same report conclusions, complete date and time values, and missing-link
notices as the screen, including inline and linked results. Included conditions
and allergies keep their labelled onset and, for conditions, end, including
ages, ranges, periods and text. The mobile PDFs also keep both supplied
bounds of effective, occurrence, procedure and device use periods. They
include displayed interpretations, direct reference ranges, explicit
consent decisions and forecast statuses. Reading a consent never causes
a transfer or changes who can receive a file.
What the recipient does with the file is beyond the app.

**Removed:** Delete, Forget this person and Clear all remove the files at once.
Clear all also invalidates earlier storage retries so they cannot restore deleted files.

**Leftovers:** if the system ends the app during a share, or before it reads an incoming file,
an unencrypted copy stays in the app's own storage until the next launch, which deletes it. On
iOS the incoming copy is in a folder that device backups include.

## Not yet decided

Retention and erasure, and how people are grouped on a device (root `tasks.md`, D2 and
D3). Transport protection and its gaps are in
[post-quantum cryptography](../post-quantum-cryptography/inventory.md) and the
service's [deployment guide](../../international-patient-summary-service-with-axum/deployment.md).
