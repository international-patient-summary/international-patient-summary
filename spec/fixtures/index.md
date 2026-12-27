# Shared reader fixtures

[`readers.json`](readers.json) holds small, fictional documents and what every reader
must make of them. A reader that disagrees fails its own tests, so the four cannot
drift apart unseen. They cover the identity and safety rules: ambiguous, versioned and
contained references, and what an `emptyReason` may claim (viewer spec §6.2 and §6.4,
mobile spec M-READ-1 and M-VIEW-5, service spec S-API-7).

The top-level `subjectChecks` array supplies reference strings and expected
acceptance to all four structural checks. Blank means Unicode White_Space
only, including U+0085 and excluding U+FEFF and U+001C.

Each case has:

| Field       | Meaning                                                                    |
| ----------- | -------------------------------------------------------------------------- |
| `bundle`    | The document                                                               |
| `patient`   | The family name of the patient an opened document shows, or `null` for none |
| `listed`    | The family name a list names (viewer and service), or `null` for none       |
| `medications`, `devices` | When given, the ordered entry names in a known section |
| `results` | Ordered labelled values in a report, including a direct value, an inline component and a linked member with a cycle |
| `allergies` | When given: the section's `state`, its `entries` words, and optional banner `alert` list |

Where `patient` is `null` the web viewer refuses the document (viewer spec §6.3), while
the mobile apps open it with no patient (mobile spec M-READ-1). A contained subject is
shown on opening but is not named in a list.

| Reader  | Test                                                                  |
| ------- | --------------------------------------------------------------------- |
| Viewer  | `src/lib/fhir/shared-fixtures.test.ts`                                |
| Android | `app/src/test/kotlin/.../ips/SharedFixturesTest.kt`                   |
| iOS     | `IPSKit/Tests/IPSKitTests/SharedFixturesTests.swift`                  |
| Service | `tests/main/api.rs` `a_list_agrees_with_the_shared_reader_fixtures`    |

The reference cases include surrounding whitespace, unfamiliar schemes and
network paths. A wrong-type target cannot name a medicine or device, and a
report referring to an allergy cannot suppress it in the banner.

Add a case here when a reading rule is added or a disagreement is found.

## Planned cases

Not in `readers.json` yet: each arrives with the change that makes every reader pass it. RR
numbers are the proposed [clinical reading rules](../clinical-reading/index.md); AU numbers are the
audit of 22 December, whose open items are in the root [tasks.md](../../tasks.md).

These need new expected fields beside `allergies`, such as the words of a section's entries
and what the PDF box says:

- An allergy beside a broken reference, and an allergies section holding only a Condition (RR-1).
- An allergies section with a narrative and no entries (RR-2).
- A high-criticality allergy with no `code` and no reaction substance (RR-3; with one is in `readers.json`).
- A `MedicationRequest` with `doNotPerform: true` (RR-4).
- A report with a result and a conclusion; a panel with members; a value beside components (RR-5).
- Two dosages without text; one with text after one without; one with only a day or time (RR-6).
- An estimated delivery date as `valueDateTime` (RR-7); an `onsetAge` with an `abatementAge` (RR-8).
- A consent that refuses; a vaccine forecast of "Contraindicated"; two interpretations (RR-9).

Text that is not JSON (`4d`, `NaN`, `0x1p3`, an unquoted word) cannot be held in a JSON file as a
`bundle`, so each reader tests it as a string (AU13).
