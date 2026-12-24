# Clinical reading rules

**Status: proposed, 2026-12-22. RR-3 is in every reader; RR-1, RR-2 and RR-11 are in some.** These are the rules the
audit of 22 December, whose open items are in the root [tasks.md](../../tasks.md), found missing or unevenly kept. Each
project's own specification governs until a rule is agreed; then the rule moves into the
viewer spec and the mobile spec (§4), in the same commit as its code, tests and
[shared fixtures](../fixtures/index.md), and its row below says so.

Wording marked † needs a clinical reviewer first (root `tasks.md`, D6).

## The principle

A reader may leave something out. It must never leave it out **silently**. Where a document
holds clinical content that a reader cannot find, cannot word or does not support, the
reader says so in the place the content would have been: on screen, in the banner and in
every export.

## Rules

| Rule | Every reader must | Audit | Status |
| --- | --- | --- | --- |
| **RR-1 Unresolved safety entries** | Say in the banner and the PDF box when an entry in Alerts or Allergies could not be found, or is not an alert or allergy. Never write "no active allergies" while one is unresolved † | AU3 | In the viewer; wording not reviewed |
| **RR-2 Narrative-only sections** | Show or print the narrative of a section with no entries. Never call such a section "Not recorded" without it † | AU7 | In every PDF's box; wording not reviewed |
| **RR-3 Unnamed allergies** | Keep a high-criticality allergy in the alert when it has no name, using the reaction's substance if given, otherwise a general word | AU8 | In every reader (viewer F-VIEW-4, mobile M-VIEW-1 and M-VIEW-4) |
| **RR-4 Do not give** | Read `doNotPerform: true` as an instruction not to give the medicine, in words, and never count it as a current medicine † | AU6 | Proposed |
| **RR-5 Reports and panels** | Show a report's results and conclusion, a panel's members, and an observation's components even when it also has a value of its own | AU9, AU17 | Proposed |
| **RR-6 Doses** | Word each dosage separately, in order, from its text or else its structured parts; never mix parts of two dosages. Where a dosage cannot be worded in full, say that part of it is not shown † | AU10 | Proposed |
| **RR-7 Dates as results** | Show `valueDateTime`, `valuePeriod` and `valueTime`, such as an estimated delivery date | AU11 | Proposed |
| **RR-8 Onset and end** | Show an onset or end given as a date, period, age, range or text | AU16 | Proposed |
| **RR-9 Qualifiers that change the meaning** | Show the end of a period, what a consent permits or refuses, an immunization forecast's status, and every interpretation, not only the first | AU17 | Proposed |
| **RR-10 Deceased** | Say that the patient has died, with the date if given, as well as leaving out the age † | AU18 | Proposed |
| **RR-11 Printable text** | Never write a character its font cannot draw. Use a font that can, or warn before the export | AU1, AU2 | Signs only (viewer F-EXP-3) |

Numbers keep every digit they were written with, as today (viewer F-VIEW-8, mobile M-VIEW-4).

## Where each reader stands

On 2026-12-22, after the first fixes, from the audit and from reading the code. "Partly" means that some cases are
handled.

| Rule | Viewer | iOS | Android |
| --- | --- | --- | --- |
| RR-1 | Yes | Section and PDF, not the alert | Section and PDF, not the alert |
| RR-2 | Screen and PDF box, not the PDF body | Yes | Yes |
| RR-3 | Yes | Yes | Yes |
| RR-4 | No | No | No |
| RR-5 | Partly | No | No |
| RR-6 | Partly | Text only | Text only |
| RR-7 | Yes | No | No |
| RR-8 | Partly | Partly | Partly |
| RR-9 | Partly | No | No |
| RR-10 | Yes | No | No |
| RR-11 | Signs only | System fonts | System fonts |

The service shows no clinical content, so only its list is affected, by reference
resolution (AU34).
