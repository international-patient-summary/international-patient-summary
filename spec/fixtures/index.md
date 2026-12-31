# Shared reader fixtures

[`readers.json`](readers.json) holds small, fictional documents and what every reader
must make of them. A reader that disagrees fails its own tests, so the four cannot
drift apart unseen. They cover the identity and safety rules: ambiguous, versioned and
contained references, and what an `emptyReason` may claim (viewer spec §6.2 and §6.4,
mobile spec M-READ-1 and M-VIEW-5, service spec S-API-7).

The top-level `jsonChecks` array supplies source text so that no test
harness normalizes escapes, duplicate keys or numeric tokens. Each accepted
case is valid JSON but fails the first IPS check (`not_a_bundle`). Rejected
cases fail during JSON input. Test keys and values for paired surrogates
and count at most 127 open containers, including empty arrays and objects.

Both mobile apps read `nameChecks` with equal and different full birth dates.
Compare sharp s and final sigma across case variants while keeping dotless i
and Japanese voicing distinct. Grouping never changes the source names.

The top-level `subjectChecks` array supplies reference strings and expected
acceptance to all four structural checks. Blank means Unicode White_Space
only, including U+0085 and excluding U+FEFF and U+001C.

For a medicine with competing inputs, the same readable concept supplies
both the entry name and its absence status. An empty inline concept leaves
the referenced medicine visible.

Each case has:

| Field       | Meaning                                                                    |
| ----------- | -------------------------------------------------------------------------- |
| `bundle`    | The document                                                               |
| `patient`   | The family name of the patient an opened document shows, or `null` for none |
| `listed`    | The family name a list names (viewer and service), or `null` for none       |
| `authors` | Ordered names, with resolved names preferred to reference displays |
| `identifierLabels` | Identifier types, then system labels or URIs in source order |
| `medications`, `devices`, `alerts`, `planOfCare` | When given, the ordered entry names in a known section |
| `results` | Report conclusion (text or coded fallback) followed by ordered values, including a direct value, an inline component and a linked member with a cycle |
| `resultsEnUS` | Optional localized viewer wording for the same results. Mobile result values keep the written dates, times and offsets. |
| `resultsPatientAsserted` | Optional per-result `PATAST` attribution flags in `results` order (report conclusion, linked results, nested members). |
| `unresolvedResults` | Number of broken or wrong-type links in the report and panels, zero by default. Count the links of each visited panel once. |
| `allergies` | When given: the section's `state`, its `entries` words, and optional banner `alert` list |
| `documentStatus` | The `Composition.status`, which each reader shows when it is not `final` |
| `notToBeDone` | For each named section, whether each entry in order says it must not be given or done |
| `resultNames`, `resultRanges` | Words that must appear among the first results row's values: each linked name, and each reference range |
| `dosageLines`, `dosageIncomplete` | For each medication entry in order: its dosages in words, one line each, and whether any is not shown in full. The viewer joins one entry's lines with "; " |
| `activities` | Each care plan's activities line in the plan of care section |
| `reactionSubstances` | The first allergy's reaction substances, each with what it caused |
| `unresolvedSafety` | How many entries of the `allergies` and `alerts` sections cannot be found |
| `otherSafetyEntries` | The names of entries in those sections that are neither an allergy nor an alert, which the banner names |
| `resultText` | Words that must appear in the first results row's values |

Where `patient` is `null` the web viewer refuses the document (viewer spec §6.3), while
the mobile apps open it with no patient (mobile spec M-READ-1). A contained subject is
shown on opening but is not named in a list.

| Reader  | Test                                                                  |
| ------- | --------------------------------------------------------------------- |
| Viewer  | `src/lib/fhir/shared-fixtures.test.ts`                                |
| Android | `app/src/test/kotlin/.../ips/SharedFixturesTest.kt`                   |
| iOS     | `IPSKit/Tests/IPSKitTests/SharedFixturesTests.swift`                  |
| Service | `tests/main/api.rs` `a_list_agrees_with_the_shared_reader_fixtures`    |

The version cases include a literal URL with a different version, a
preferred literal match and a tie. Numeric or padded target fields cannot
stand in for the requested strings. The other reference cases include
surrounding whitespace, unfamiliar schemes and
network paths. A single leading slash is accepted on Type/id. A path prefix
or an invisible non-whitespace prefix cannot match by suffix. Contained
panels resolve siblings in the same report and stop on cycles. RR-7 covers
an estimated date, a fractional time, an instant, both kinds of open period
and a closed period spanning midnight. A missing member leaves those results visible. A Flag cannot
empty Alerts, and CarePlan names prefer title, description, then category. A wrong-type target cannot name a medicine or device, and a
report referring to an allergy cannot suppress it in the banner.

RR-2 pairs an allergy with a patient story. Neither has structured entries.
The `narratives` array gives their plain text in document order. The viewer
tests both phrases in Markdown and the rendered PDF. The mobile readers
check the same text before layout.

Viewer task P10-T6 checks two high-criticality allergies with the same name.
The `allergies.patientAsserted` flags follow both the entry order and the
alert order in this case. Only the first has the `PATAST` code and the
v3-ObservationValue system in one `meta.security` coding. The second has
them in separate codings and a matching pair only in `meta.tag`.

The linked-observation `PATAST` case pairs a `DiagnosticReport` with two
linked `Observation`s (one marked `PATAST`, one with a nested `hasMember`
marked `PATAST` beside an unmarked sibling) using trailing-zero decimals
(`4.00`, `5.50`, `0.20`, `0.10`). `resultsPatientAsserted` checks that
only the marked observations are attributed to the patient and never the
report or unmarked siblings.

RR-3 checks an unnamed high-criticality allergy beside one named only by
a later reaction. A `null` in `allergies.entries` or `allergies.alert` means
that the row must remain present without a supplied substance. The apps
use the resource type for the alert. The viewer uses its localized fallback.

RR-8 checks condition onset and abatement followed by allergy onset.
The `timing` arrays give the values in document order, with onset before
abatement. Mobile readers compare the bounds ignoring spacing. The viewer
uses the US English wording in `timingEnUS`. Cases cover dates, open and closed
periods, ages, one-sided and two-sided ranges, and free text.

RR-9 checks closed, end-only and start-only periods for a medication,
procedure and device in document order. The mobile apps use an ellipsis
for an open bound. The viewer uses the localized wording in `periodsEnUS`.

The second RR-9 document pairs a permission with nested exceptions,
including a denial. Mobile tests compare each decision and its context in
`consent`. The viewer checks the formatted `consentEnUS`. Plan of Care
includes several forecasts with different statuses. A report checks repeated
interpretations on a panel, components with and without a value, and a
linked member.

Add a case here when a reading rule is added or a disagreement is found.

## Planned cases

Not in `readers.json` yet: each arrives with the change that makes every reader pass it. RR
numbers are the proposed [clinical reading rules](../clinical-reading/index.md); AU numbers are the
audit of 22 December, whose open items are in the root [tasks.md](../../tasks.md).

These need new expected fields beside `allergies`, such as the words of a section's entries
and what the PDF box says:

- An allergy beside a broken reference, and an allergies section holding only a Condition (RR-1).
- Two dosages without text; one with text after one without; one with only a day or time (RR-6).

Text that is not JSON (`4d`, `NaN`, `0x1p3`, an unquoted word) cannot be held in a JSON file as a
`bundle`, so each reader tests it as a string (AU13).
