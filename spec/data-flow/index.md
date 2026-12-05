# Where patient data goes

A factual map of what each project does with a patient summary, drawn from each
project's specification, which governs if the two ever differ. It is **not a privacy
statement**: that is a promise by whoever runs a copy, naming them, their legal basis,
their retention periods and who to contact, and none of that is decided here.

## At a glance

| Project     | Holds patient data     | Sends it                                    |
| ----------- | ---------------------- | ------------------------------------------- |
| Website     | None                   | None                                        |
| Web viewer  | In the tab's memory    | Only to a service the person signs in to    |
| Service     | In Postgres            | To callers its access policy allows         |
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

**Kept:** the open document, in memory only; closing or reloading loses it. The browser
keeps only the language, theme and text size (`localStorage`) and, during a sign-in,
the pending sign-in (`sessionStorage`). Tokens stay in memory.

**Out:**

- Downloads (JSON, YAML, Markdown, PDF) and printing, when asked. The files are then
  outside the viewer's control.
- To a configured service, only after sign-in, and only to store, list, open or delete.
  The identity provider handles the sign-in and receives no document.
- Share shares the app's address, never a document.
- A document's narrative cannot load remote images; a link in it is followed only if
  the person clicks it.

The backendless tour uses published fictional examples and sends nothing.

## Service

**In:** documents and requests from callers with a valid token.

**Kept:**

- `ips_documents`: the whole document. The service does not encrypt it.
- `ips_access_log`: token subject and issuer, action, document id, status and time. No
  document content, name, email or token.
- Logs: document ids, never content, names or identifiers.
- Whatever the operator backs up.

**Out:** documents, and a list with each one's title, date and subject, to anyone
whose role may read: **every** stored document, not only their own. With Keycloak, it
fetches the realm's keys, sending no document.

**Removed:** a delete removes the row. It keeps the access log and does not reach
backups. Nothing expires by itself.

## iOS and Android apps

**In:** a file, a document opened or shared from another app, the clipboard when the
person taps Paste, or a fictional example.

**Kept:** summaries and relationships, encrypted with a key that never leaves the
device, excluded from backups and device transfer. No account and no network access.
The window is covered when the app leaves the foreground.

**Out:** only what the person shares: the original file or a one-page PDF, to the app
they choose, through a temporary copy that is deleted afterwards. What the recipient
does with it is beyond the app.

**Removed:** Delete, Forget this person and Clear all remove the files at once.

## Not yet decided

Who may read each stored document, retention and erasure, and how people are grouped
on a device (root `tasks.md`, D1 to D3). Transport protection and its gaps are in
[post-quantum cryptography](../post-quantum-cryptography/inventory.md) and the
service's [deployment guide](../../international-patient-summary-service-with-axum/deployment.md).
