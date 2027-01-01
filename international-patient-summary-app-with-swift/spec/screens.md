[Specification](index.md) › §4

# 4. Screens

## 4.1 Summaries (home)

- **M-LIST-1** Lists the open summaries, newest first. Each row: patient
  name (or the document title when there is none), document title, and
  document date written with the month as text.
- **M-LIST-2** Actions: Import file, Paste, Load examples, About. Each row
  can be deleted (swipe and an explicit Delete action). An empty list says
  how to open a summary and offers the same three ways.
- **M-LIST-3** A refusal (M-CHECK-1/2) is shown as an alert naming the
  problem and its code; the list does not change.

## 4.2 Summary

- **M-VIEW-1 Banner.** Patient name, birth date and age (in years for an adult, in months, weeks or days for a child), gender,
  and identifiers labelled by their readable type, otherwise the short
  system name or URI (as the web viewer's `systemLabel`). A type can
  label a value even when the system is missing. Omit blank values.
  Above everything else, an alert box lists active, unrefuted allergies with criticality
  `high`, and says so when the allergies section is missing. An allergy with
  no name is listed there too, under a general word. Words, not colour alone.
  The box also warns, naming the section, for each entry of an Alerts or
  Allergies section that cannot be found (M-READ-1), and names each entry there
  that is neither an AllergyIntolerance nor a Flag as "Not an allergy or
  alert". While an entry is unresolved the section never reads as "None
  known" (M-VIEW-5). A patient the document says has died
  (`deceasedBoolean` true, or a `deceasedDateTime`) is said to be
  "Deceased", with the date when given, and no age is shown.
  For patient and author names, prefer a readable official name, then
  usual, then another use, then old or maiden. Use the first readable name
  within each group. Prefer its nonblank text as written, otherwise join
  its nonblank prefix, given, family and suffix parts in that order. A
  parts-only name needs a given or family name so a title alone cannot
  identify someone in the banner or family list.
  A valid partial birth date stays partial. If a birth date cannot be
  parsed (including year zero), show its source text. Show an age only for
  a valid, full birth date that is not in the future.
  A month ends for age purposes only once the birth day number is reached.
  Someone born on 29 February 2008 is 17 years 11 months on 28 February 2026.
  The age is written in the units a clinician reads for that age (the NHS
  Common User Interface bands, as Lily Design System's `ageParts`), counted
  in whole calendar units from the birth date to today, in the reader's
  language: under 28 days, the days; under 1 year, the weeks and days; from
  1 year to under 2, the months and days; from 2 years to under 18, the
  years and months; from 18, the years alone. A birth date has no time of
  day, so hours and minutes are never shown; a baby born today is 0 days. A
  zero second part is left out ("3 years", not "3 years 0 months"); the parts
  are separated by a space, with no "and" or comma ("2 years 1 month"). The
  banner and the PDF header (M-PDF-1) say the age the same way. The banner's
  sentence puts the age beside the birth date as before; only the age's
  words are longer for a child.
- **M-VIEW-2 Document.** Title, date, and authors' names. Prefer a
  resolved author's readable name to the reference display. Use the
  display when the target is missing or has no readable name. A
  `Composition.status` other than `final` is shown in words with them, and
  in the PDF's header; on screen `entered-in-error` also stands out by
  colour.
- **M-VIEW-3 Sections.** In Composition order, then any required section
  the Composition lacks, labelled "Section missing from document".
  Allergies are never collapsed. A known section is headed with the app's
  name for it, in the reader's language; the document's own title, when it
  differs, is shown beneath it as written (the web viewer's `SectionView`).
- **M-VIEW-4 Entries.** One row per entry. Main text: the entry's concept
  (`code`, `medicationCodeableConcept` or the referenced Medication's
  `code`, `vaccineCode`, the referenced Device's `type`; for an allergy with
  no `code`, the first `substance` its reactions name); an entry nothing
  names shows its resource type and says it has no description.
  Show "Stated by the patient" with a row when a single coding in the
  section entry resource's `meta.security` has both the exact system
  `http://terminology.hl7.org/CodeSystem/v3-ObservationValue` and code
  `PATAST` (F-ENTRY-4 in the viewer). Repeat the label on that entry's
  high-criticality alert (M-VIEW-1). When a linked Observation reached
  through `DiagnosticReport.result` or `Observation.hasMember` carries
  that security label, keep "Stated by the patient" on that individual
  result on screen and in the PDF without attributing sibling observations
  or the containing report or panel to the patient. A display string, a
  tag or the label on another resource cannot supply the attribution.
  Name a CarePlan by title, then description, then category. Interpret
  absence codes only for allergies, conditions, procedures, medicines,
  immunizations, devices and device use. An active Flag remains an entry.
  Only a Medication or Device supplies the corresponding referenced concept
  or absence code. For a missing or mistyped target use the reference display.
  For both medication statements and requests use a readable inline
  concept first. If it has no nonblank display, text or code, try the
  referenced Medication. Use the same concept for the name and absence
  check so a competing reference cannot hide an inline medicine.
  A resource with no concept of its own is named by its `title`, then
  `description`, then `category`.
  Detail lines, when present: first, for a resource with `doNotPerform: true`,
  "Do not give" (a medication statement or request) or "Do not do" (any
  other), and such a medicine is never counted as a current one; status
  (clinical, verification, or `status`); criticality, type, reactions and
  reaction substances (allergies); dosage (medications); activities (care
  plans); onset or effective
  (`effectiveDateTime`, `effectivePeriod` or `effectiveInstant`) or
  occurrence date, else `date`, `recordedDate` or `issued`; value with unit, or value text, and interpretation
  (observations); dose number and lot number (immunizations).
  Each dosage is a line of its own, in order, and parts of two are never put
  on one line. A dosage with `text` is that text, followed by its
  `patientInstruction` when that says something else. Otherwise it is its
  parts, worded as the web viewer words them, in this order: the dose
  (`doseAndRate`'s `doseQuantity` or `doseRange`), `route`, `timing.code`,
  the frequency, `timing.repeat.when` (the codes as written), "as needed"
  (with the reason `asNeededCodeableConcept` gives, in brackets), `site`,
  `method`, `additionalInstruction` and `patientInstruction`. The frequency
  is "N times every P" ("1 time" when N is 1), from `repeat.frequency` (once
  when there is none),
  `period` and `periodUnit`, with the period in the reader's words ("1
  week", "8 hours"); it is left out when `timing.code` already says how
  often. When such a dosage says anything more (another part of a repeating
  timing, a rate, a maximum, a second dose and rate), or holds a part that
  cannot be read, a line says "Dosage not shown in full". Each reaction shows
  its manifestations and its severity in the reader's words ("Severe
  reaction"). A substance a reaction names that is not the allergy's own name
  (ignoring case) is shown as "Reaction substance", with what it caused:
  "Amoxicillin (Hives)". A CarePlan's activities are one line: each named by
  its `detail` or the resource it references (`code`, medicine,
  `description`, else the reference's display), with its status in words.
  One with `doNotPerform: true` starts "Do not give" (a medicine) or "Do not
  do", and is named "Not stated" if nothing names it. A referenced activity
  that cannot be found but has a display says "Part of this entry could not
  be read". Those that cannot be named are counted: "Activities that could
  not be shown: N". Label allergy and condition onset and condition abatement
  separately, including in the PDF. Keep dates at the supplied precision,
  timestamps with their offsets, and both written period bounds (use “…” for a
  missing bound). Show an age or range with its units, digits and any
  comparator. Keep a one-sided range one-sided. Preserve free text. Never
  derive a date from an age or use age, free text or abatement to order entries.
  For effective, occurrence, performed and device timing periods, keep both
  written bounds on screen and in the PDF. Show “…” at the open end. Only
  a supplied start can order a period. Keep an occurrence or procedure
  described in words as text.
  Pair every vaccine forecast status with its vaccine names or target
  disease. Keep the words in the document. For Consent, show the category
  or scope and keep the record status separate from each decision. Label
  explicit permit and deny decisions in the reader's language. Keep each
  provision's actions, codes and period. Number nested exceptions in order.
  Leave absent decisions unspecified. Reading a consent never authorizes
  sharing.
  Show the direct value together with labelled inline
  components. Start a report's result detail with its DiagnosticReport.conclusion
  or, if absent or blank, the first readable conclusionCode. Keep it even
  without linked measurements. Follow DiagnosticReport.result and Observation.hasMember
  to Observations with the M-READ-1 resolver at each step. Include each
  resolved observation once per row in reference order, with its name,
  interpretations and any non-final status, in the app's words (M-VIEW-7).
  One with no value, component or member to show is still named, with "No
  readable value", and so is a named component with no value. Each component and linked observation keeps its own
  reference ranges. Keep all readable
  interpretations in order on their own observation or component, even
  without a measured value. Show each direct reference range as text or
  as the supplied bounds. The PDF carries the same details.
  Cycles and repeated references
  add no warning. If a result or member cannot be resolved to an Observation,
  show the existing missing-entry notice once on the affected row, including
  in the PDF when the row is printed. Keep its other values.
  Show `valueDateTime` and `valueTime` as written, including seconds, fractional
  digits and any offset. For `valuePeriod` join the written bounds with an en
  dash and mark a missing bound with “…” on that side. An empty period supplies
  no value. These rules apply to direct, component and linked results.
  A JSON numeric clinical value is written with its exact
  source token, including trailing zeroes, precision and exponent, without
  rounding or normalisation. The detail shown on screen and in the PDF is
  the same value. Always keep laboratory result precision and always display
  the full precision. Other types use their `code` and `status`. Each
  reaction is written with its own severity, never one severity for all, and
  a scoped statement of absence ("No known food allergy") beside other
  entries stays listed.
- **M-VIEW-5 Absent and unknown.** Four states in words: "None known"
  (`emptyReason` `nilknown`, IPS `no-known-…`, SNOMED CT "no known" codes);
  "Not recorded" (`notasked`, `notstarted`, IPS `no-…-info`, or no entries);
  "Information unavailable" (`unavailable`, `withheld`, `closed`); and
  "Section missing from document" (M-VIEW-3). An `emptyReason` code counts only from
  `list-empty-reason`; a reason without one is "Information unavailable",
  never "None known". The absent-data rules are the
  web viewer's `src/lib/fhir/absent.ts`.
- **M-VIEW-6 Narrative.** A section's narrative is shown as plain text, with
  the markup removed; no web view renders it, so nothing in it runs or
  loads. Each block is a line of its own, a list item starts with "•", and
  a row's cells are joined by " | ". Comments, scripts and styles are left
  out, HTML's entities are decoded, and text that only looks like markup
  ("<5 mmol/L") stays. If a comment, script or style has no closing marker,
  keep reading the following text. Search the remaining narrative for each
  missing marker only once, even with many unclosed tags.
  A section with narrative but no entries shows the narrative, and
  where its state would read "Not recorded" (M-VIEW-5) it says instead that
  there are no structured entries and the document's text follows.
- **M-VIEW-7 Codes.** Display prefers `coding.display`, then
  `CodeableConcept.text`, then `system|code` (the web viewer's
  `displayOf`). An interpretation with neither a display nor text, whose code
  (from `v3-ObservationInterpretation`, or a bare coding) the app knows, is
  shown in the app's words ("Critically high"). A status, verification status, allergy type or criticality
  is read as its code first ("active"), and shown in the app's own words in
  the reader's language when the app knows the code; an unknown code is
  shown as the document wrote it. `clinicalStatus` and `verificationStatus`
  select from their standard HL7 code system (or a bare coding without a
  `system`), never from another `system`. Codes shown on one line are joined
  with the language's list separator.
- **M-VIEW-8 Contents.** The summary offers its contents after the banner:
  one entry per section, in the summary's order, each named as its section
  is and labelled as a group in the reader's language. Choosing an entry
  scrolls the summary to that section's heading.

## 4.3 About

- **M-ABOUT-1** Says the app is not a medical device; what it keeps (on
  this device only, encrypted, until deleted: M-STORE-1, M-STORE-2) and
  sends (nothing, unless you share); the IPS version
  (2.0.1); the app version; and offers **Clear all** (M-PRIV-3).

## 4.4 Tablets and wide windows

- **M-TAB-1 Side by side.** In a wide window (an iPad, an unfolded iPhone
  Duo, or Android at 840 dp and wider) the summaries list stays on the leading side and the
  open summary fills the rest, with no Back. The open summary's row is
  selected; before one is chosen the other side says "Open a summary".
  Deleting or clearing the open summary empties that side too (M-PRIV-3).
  A narrow window is the phone layout: one screen at a time, with Back.
- **M-TAB-2 Keyboard.** With a hardware keyboard, Command (iOS) or Ctrl
  (Android) with O imports a file, with V pastes, with E loads the
  examples, and with Delete (Backspace) deletes the open summary. Each does
  exactly what its button does, through the same check, and the system's
  shortcut list names them in the interface's language.
- **M-TAB-3 Drop.** One JSON file, or text, dragged from another app onto
  the summaries list opens as if imported or pasted: a file over the limit
  is refused by its size before it is read (M-CHECK-2), and everything
  else goes through the same check. The list shows that it will take the
  drop. The app keeps no copy of the dropped file.
- **M-TAB-4 Fold.** On a phone that folds (an iPhone Duo, or an Android
  foldable), folding or unfolding keeps every open summary, every
  relationship (M-PEOPLE-3) and the summary being read; the layout follows
  the new window as M-TAB-1 says.

## 4.5 People: families and carers

One person often reads summaries for several: a parent for their children,
an adult for their parents, a carer for the people they look after.

- **M-PEOPLE-1 Same person.** Two summaries are about the same person when
  their patients share an identifier (the same `system` and `value`; an
  identifier without a `system` links nothing), or
  when both have the same name and valid full birth date (year 0001–9999).
  Compare the name as the banner writes it, ignoring case, accents and
  spacing. For case comparisons treat ß and ẞ as ss, and final ς as σ.
  Compare the original identifier system and value as separate fields,
  even when they contain control characters. Labels never identify a person.
  Vowel signs, tone marks and voicing marks, as in Hindi, Thai
  and Japanese, are part of the name. The link is transitive. A summary
  whose patient has no identifier and lacks a name or a birth date is a
  person of its own. Linking is for display only: no document is merged or
  changed.
- **M-PEOPLE-2 Grouped list.** The Summaries list is grouped by person.
  Each person has a heading (their name from their newest summary, or
  "Patient not named"; their relationship, if set; and their birth date)
  with their summaries beneath, newest first. People are in the order of
  their newest summary. The heading is a heading to the screen reader.
- **M-PEOPLE-3 Relationship.** Each person can be given their relationship
  to the person using the app: Me, My partner, My parent, My child, My
  sibling, My grandparent, My grandchild, Other family, Someone I care for,
  or Not set (the default). It is chosen from the person's heading (a
  button labelled "Options for" and the name), and shown in the heading and
  in the summary's banner. Only one person can be Me: choosing Me for one
  person sets the last one back to Not set. When a new summary joins two
  people, or a deletion parts one, each person takes the relationship of
  their newest summary that has one, and if two are then Me, the one with
  the newer summary stays Me. A relationship is the app's
  note, never part of a document: it is saved with the summaries
  (M-STORE-1), deleted with them (M-PRIV-3), and never shared.
- **M-PEOPLE-4 Forget a person.** The same button offers Forget this
  person, which, after confirming, deletes every summary about them and
  their relationship (M-STORE-4). The confirmation says how many summaries
  that is.
