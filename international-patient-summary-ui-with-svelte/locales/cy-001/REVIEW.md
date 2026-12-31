# Welsh (cy-001) translation review

The Welsh strings in `messages.yaml` are machine-drafted. Before release, a fluent
Welsh-speaking clinician must review them, ideally against NHS Wales / GIG Cymru
patient-facing terminology.

Please check in particular:

- Mutations after digits in plural messages (for example `2 flynedd`, `3 chofnod`,
  `2 ddiwrnod`), and the `{$count} o …` plural construction used for the
  "other" form.
- The gender of `munud` (drafted as feminine: `1 funud`, `2 funud`).
- Whether `format.age.years` should use the age form (`… blwydd oed` / `… oed`)
  rather than `blwyddyn` / `blynedd`.
- FHIR resource names `Bundle` and `Composition` are left in English.

## Changed 2026-12-31

New machine drafts, several of them safety wording (check `values.doNotGive` and
`values.doNotDo` first): `values.doNotGive`, `values.doNotDo`, `values.dosageIncomplete`, `values.partNotRead`, `values.sampledData`, `values.activitiesNotShown`, `fields.instruction`, `fields.notice`, `fields.contraindicated`, `status.not-started`, `status.scheduled`, `status.health-unknown`, `summary.notActive`, `patient.oldIdentifier` and `load.errors.unreadable`.

## Changed 2026-12-23

`viewer.documentFailed`, `values.resourceUnreadable`, `service.summaries.confirmDeleteNamed` and `service.errors.tooLarge` are new machine drafts.

## Changed 2026-12-18

The `edit.*` and `editEntry.*` strings (19 December), `fields.source`, `values.patientStated`, `export.jsonEdited`, `summary.edited`, `service.save.copy`, `export.missingCharactersWarning` and `summary.missingCharacters` (24 December) are new machine drafts.

## Changed 2026-12-05

The `service.*` and `tour.*` strings about the access key are new machine drafts.

## Terms I am least sure of

| Key                                | Welsh (draft)                          | English                                 |
| ---------------------------------- | -------------------------------------- | --------------------------------------- |
| `sections.procedures.title`        | Hanes triniaethau                      | History of procedures                   |
| `sections.functionalStatus.title`  | Statws gweithredol                     | Functional status                       |
| `sections.advanceDirectives.title` | Penderfyniadau ymlaen llaw             | Advance directives                      |
| `fields.criticality`               | Critigolrwydd                          | Criticality                             |
| `fields.abatement`                 | Wedi gwella                            | Resolved (abatement)                    |
| `fields.dosage`                    | Dosio                                  | Dosage                                  |
| `status.relapse`                   | Atglafychiad                           | Relapse                                 |
| `status.remission`                 | Wedi cilio                             | Remission                               |
| `status.recurrence`                | Wedi digwydd eto                       | Recurrence                              |
| `interpretation.S`                 | Sensitif                               | Susceptible                             |
| `interpretation.HU`                | Uchel sylweddol                        | Significantly high                      |
| `document.custodian`               | Ceidwad                                | Custodian                               |
| `values.yes` / `values.no`         | Ie / Na                                | Yes / No                                |
| `format.frequency`                 | {$frequency} gwaith bob {$periodLabel} | {$frequency} times every {$periodLabel} |

## Tour strings (added 2026-11-15)

The `tour.*` keys and `header.tour` are machine-drafted too (tasks P9-T6).
Please check the register of the sign-in wording, and that the tour is clearly
described as a demonstration with no server. The key `example`
must stay as it is.
`fields.reactionSubstance` is also a new machine draft.
