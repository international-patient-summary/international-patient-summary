# Shared reader fixtures

[`readers.json`](readers.json) holds small, fictional documents and what every reader
must make of them. A reader that disagrees fails its own tests, so the four cannot
drift apart unseen. They cover the identity and safety rules: ambiguous, versioned and
contained references, and what an `emptyReason` may claim (viewer spec §6.2 and §6.4,
mobile spec M-READ-1 and M-VIEW-5, service spec S-API-7).

Each case has:

| Field       | Meaning                                                                    |
| ----------- | -------------------------------------------------------------------------- |
| `bundle`    | The document                                                               |
| `patient`   | The family name of the patient an opened document shows, or `null` for none |
| `listed`    | The family name a list names (viewer and service), or `null` for none       |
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

Add a case here when a reading rule is added or a disagreement is found.
