# Mobile release plan

Ship the offline viewer first. The current apps can import, display, group and share an IPS, and reopen encrypted records after a restart. Online links, service sign-in and authoring each change what the app does with a record. They have separate phases in the [iOS plan](international-patient-summary-app-with-swift/plans.md) and [Android plan](international-patient-summary-app-with-kotlin/plans.md).

## What needs to be true for release

1. **A reader can identify the person and trust the displayed record.** Use the same fictional documents on both platforms. Compare the banner, allergy alert, family grouping and exported PDF, including missing data, partial dates, multiple names and precise quantities. Sharing JSON must return the original bytes.
2. **A record survives an ordinary interruption.** Verify the store across device lock, restart, low storage and a failed write. A reader needs to know if an import was only opened in memory. Verify deletion after relaunch and backup exclusion after reimport.
3. **People can use the released languages.** The shared translation source has 65 localizations besides US English. On 2026-11-18 all 10,790 non-English entries in the main iOS catalog had the state `needs_review`. Placeholder and completeness tests run automatically. Release-language claims require the clinical review in M-I18N-2 and a walkthrough using the platform screen reader.
4. **A signed build passes the device checks.** Exercise the oldest supported OS and a current phone, plus a wide window, with fictional summaries. Record the build, OS, locale, text size and outcome alongside each platform's existing §9 checklist. Keep screenshots and test reports free of real records.

The [release checklist](tasks.md) puts data integrity and privacy ahead of new capabilities.

## Reader checks, 29 December 2026

Check patient attribution against two allergies with the same name.
Keep the label with the marked entry in mobile alerts, rows and PDFs,
and with individual linked observations (including nested `hasMember`
results) without attributing their siblings or the parent report.

Check that an unnamed high-criticality allergy stays in the alert beside
one named only by a later reaction. Protect the sole substance from
reaction removal in the viewer.

Check the version before choosing between a literal URL and the same
URL without its history suffix. Test ties and malformed target fields
against the shared patient cases.

Check tour reads and deletes with uppercase UUIDs. Test the list field
limits at the exact UTF-8 byte boundary and one byte above it. Compare
the full read with the input after assigning the document id.

Compare a narrative-only allergy and patient story across the three readers.
Read the exported text back from the PDF and verify the omission notice
when a long story would displace the allergy.

Check author names, identifier labels and competing medication fields
against the same documents on iOS, Android and the web. Verify that
case variants agree on both phones under the existing M-PEOPLE-1 rule.
The broader decision about grouping people by name and birth date remains
with the owner (D2). Localize the introduction's two reference headings
and retain bookmarks on all pages that used the English headings.

Use the service's existing limit of 127 open containers for all imports.
Check the original JSON text for unpaired surrogate escapes, including
values overwritten by a repeated key. Preserve earlier mobile imports
when reopening the encrypted store. Confirm that long, broken narratives
remain readable without repeated searches for missing closing markers.
Check service list field sizes in bytes, keep full reads intact and enforce
the viewer's UUID format. Test tour sign-out and reset with requests still
pending. Check Arabic result direction, Latin accents and the explicit
home filename in website search.

## Release follow-up, 28 December 2026

The [second audit review](tasks.md#second-audit-review-28-december-2026)
covers the remaining work from the 25 December branch. Verify the readers
against the same condition and allergy timing, report conclusions,
temporal results, open and closed periods, broken links, contained panels,
malformed subject paths and month-end dates.
Verify nested consent decisions, repeated interpretations and vaccine
forecast statuses in all three readers and human-readable exports.
Clinical wording, language review and device checks still gate release.

## Audit work, from 2026-12-22

The audit of 22 December covered every project, not only the apps. Its tasks, AU1 to AU40, are in [tasks.md](tasks.md), with the evidence for each that is open. The release goals above depend on them: a reader cannot yet trust the displayed record (goal 1) while a mobile screen can leave out a dose or a result without saying so.

By 2026-12-24, steps 1, 3, 4 and 5 are done but for AU2 (fonts), the wording-bound parts of AU35 and AU37, and AU40 (others' releases). Step 2 is next, and needs the clinical reviewer (D6).

The order:

1. **Stop the PDF and the banner misleading.** AU1, AU3, AU4, AU5, AU7, AU8 and AU12: small fixes that need no new clinical wording. AU2 follows, because it needs a choice of fonts.
2. **Agree what every reader must show.** Settle the proposed [clinical reading rules](spec/clinical-reading/index.md) with a clinical reviewer, add each as shared fixtures, then change the readers together: AU6, AU9, AU10, AU11, then AU16 to AU20.
3. **Protect the record.** AU13 to AU15 and AU21 to AU25: strict parsing, edits that lose nothing, no crash on odd input, and no plaintext copy left behind.
4. **Guard the repository.** AU27 to AU29 can start at once, beside step 1: CI for the website's tests, coverage gates and GitHub's protections.
5. **Speed, website and the rest.** AU26, AU30 to AU34, then the low items AU35 to AU40.

Hold clinical use of the PDFs, and of the mobile apps for medicines and results, until steps 1 and 2 are done.
