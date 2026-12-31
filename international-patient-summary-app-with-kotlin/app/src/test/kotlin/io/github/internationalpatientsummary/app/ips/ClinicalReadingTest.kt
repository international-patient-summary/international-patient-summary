// Reading rules that must not drop or mislead (M-VIEW-2, M-VIEW-4, M-PDF-1).
package io.github.internationalpatientsummary.app.ips

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClinicalReadingTest {
    /** A document with one section of `code` listing each resource, or `listed` references. */
    private fun read(code: String, vararg resources: String): Summary {
        val references = resources.indices.joinToString(",") { """{"reference":"urn:uuid:r$it"}""" }
        return SummaryReader.open(
            Fixtures.bundle(
                """{"code":{"coding":[{"system":"http://loinc.org","code":"$code"}]},"entry":[$references]}""",
                *resources.mapIndexed { index, resource -> """{"fullUrl":"urn:uuid:r$index","resource":$resource}""" }
                    .toTypedArray(),
            ),
            1,
        )
    }

    private fun entries(code: String, vararg resources: String): List<Entry.Resolved> =
        read(code, *resources).sections.first().entries.map { it as Entry.Resolved }

    private fun kinds(entry: Entry.Resolved) = entry.details.map { it.kind.name }

    private fun dosages(entry: Entry.Resolved) =
        entry.details.filter { it.kind.name.startsWith("DOSAGE") }.map { "${it.kind.name} ${AppWords.english(it.value)}" }

    private fun words(entry: Entry.Resolved, kind: DetailKind) =
        entry.details.filter { it.kind == kind }.map { AppWords.english(it.value) }

    private fun value(entry: Entry.Resolved) = entry.details.single { it.kind == DetailKind.VALUE }.value

    @Test fun aProhibitionIsSaidOnAnyResourceAndIsNotACurrentMedicine() {
        val (medicine, service, permitted) = entries(
            "18776-5",
            """{"resourceType":"MedicationRequest","status":"active","doNotPerform":true,"medicationCodeableConcept":{"text":"Aspirin"}}""",
            """{"resourceType":"ServiceRequest","status":"active","doNotPerform":true,"code":{"text":"Blood transfusion"}}""",
            """{"resourceType":"ServiceRequest","status":"active","doNotPerform":false,"code":{"text":"Physiotherapy"}}""",
        )
        assertEquals("NOT_TO_BE_GIVEN", kinds(medicine).first())
        assertEquals("NOT_TO_BE_DONE", kinds(service).first())
        assertFalse(kinds(permitted).any { it.startsWith("NOT_TO_BE") })
        assertFalse(OnePage.isCurrentMedication(medicine))
    }

    @Test fun aProhibitionIsNeverTrimmedFromThePage() {
        val summary = read(
            "18776-5",
            """{"resourceType":"ServiceRequest","status":"completed","doNotPerform":true,"code":{"text":"Blood transfusion"}}""",
        )
        val section = OnePage.of(summary).sections.first { it.section.key == SectionKey.PLAN_OF_CARE }
        assertEquals(1, section.mustShow.size)
    }

    /** RR-6: one line for each dosage, never parts of two on one line. */
    @Test fun eachDosageIsWordedOnItsOwn() {
        val (first, second) = entries(
            "10160-0",
            """{"resourceType":"MedicationStatement","status":"active","medicationCodeableConcept":{"text":"Drug a"},"dosage":[{"doseAndRate":[{"doseQuantity":{"value":10.50,"unit":"mg"}}],"route":{"text":"oral"},"timing":{"code":{"text":"Every morning"}}},{"text":"Inject 4 units under the skin at bedtime"}]}""",
            """{"resourceType":"MedicationRequest","status":"active","medicationCodeableConcept":{"text":"Drug b"},"dosageInstruction":[{"doseAndRate":[{"doseQuantity":{"value":5,"unit":"mg"}}],"timing":{"repeat":{"frequency":1,"period":1,"periodUnit":"wk"}}},{"timing":{"repeat":{"timeOfDay":["08:00:00"]}}},{"text":"Then stop"}]}""",
        )
        assertEquals(
            listOf("DOSAGE 10.50\u00a0mg, oral, Every morning", "DOSAGE Inject 4 units under the skin at bedtime"),
            dosages(first),
        )
        assertEquals(
            listOf("DOSAGE 5\u00a0mg, 1 times every 1 week", "DOSAGE_INCOMPLETE ", "DOSAGE Then stop"),
            dosages(second),
        )
    }

    @Test fun aLinkedResultWithNoValueIsStillNamed() {
        val row = entries(
            "30954-2",
            """{"resourceType":"DiagnosticReport","status":"final","result":[{"reference":"urn:uuid:r1"},{"reference":"urn:uuid:r2"},{"reference":"urn:uuid:r3"}]}""",
            """{"resourceType":"Observation","status":"final","code":{"text":"Hb"},"valueQuantity":{"value":13.20,"unit":"g/dL"}}""",
            """{"resourceType":"Observation","status":"final","code":{"text":"Culture"}}""",
            """{"resourceType":"Observation","status":"preliminary","code":{"text":"Smear"}}""",
        ).first()
        assertEquals("Hb: 13.20\u00a0g/dL; Culture; Smear: preliminary", value(row))
    }

    @Test fun linkedResultsAndComponentsKeepTheirRanges() {
        val row = entries(
            "30954-2",
            """{"resourceType":"DiagnosticReport","status":"final","result":[{"reference":"urn:uuid:r1"},{"reference":"urn:uuid:r2"}]}""",
            """{"resourceType":"Observation","status":"final","code":{"text":"Potassium"},"valueQuantity":{"value":6.50,"unit":"mmol/L"},"referenceRange":[{"low":{"value":3.5,"unit":"mmol/L"},"high":{"value":5.1,"unit":"mmol/L"}}]}""",
            """{"resourceType":"Observation","status":"final","code":{"text":"Pressure"},"component":[{"code":{"text":"Systolic"},"valueQuantity":{"value":150,"unit":"mmHg"},"referenceRange":[{"text":"90 to 120"}]}]}""",
        ).first()
        assertEquals(
            "Potassium: 6.50\u00a0mmol/L (3.5\u00a0mmol/L – 5.1\u00a0mmol/L); Pressure: Systolic: 150\u00a0mmHg (90 to 120)",
            value(row),
        )
    }

    @Test fun instantsAndIssuedDatesOrderResults() {
        val summary = read(
            "30954-2",
            """{"resourceType":"Observation","code":{"text":"Vague"},"effectiveDateTime":"yesterday"}""",
            """{"resourceType":"Observation","code":{"text":"Old"},"effectiveDateTime":"2020-01-01"}""",
            """{"resourceType":"Observation","code":{"text":"Instant"},"effectiveInstant":"2026-05-06T07:08:09Z"}""",
            """{"resourceType":"DiagnosticReport","code":{"text":"Issued"},"issued":"2025-02-03T04:05:06Z"}""",
        )
        val results = OnePage.of(summary).sections.first { it.section.key == SectionKey.RESULTS }
        assertEquals(
            listOf("Instant", "Issued", "Old", "Vague"),
            results.others.map { ((it as PdfRow.Item).entry as Entry.Resolved).text },
        )
    }

    @Test fun theDateOfDeathIsRead() {
        val bytes = String(Fixtures.bundle("")).replace(""""id":"p1",""", """"id":"p1","deceasedDateTime":"2026-01-02",""")
        val patient = SummaryReader.open(bytes.toByteArray(), 1).patient!!
        assertTrue(patient.deceased)
        assertEquals("2026-01-02", patient.deceasedDate)
    }

    /** M-PDF-2: a care plan that says not to do something is never trimmed. */
    @Test fun aRefusedActivityIsNeverTrimmed() {
        val summary = read(
            "18776-5",
            """{"resourceType":"CarePlan","status":"completed","title":"Plan","activity":[{"detail":{"doNotPerform":true,"code":{"text":"Running"}}}]}""",
        )
        val section = OnePage.of(summary).sections.first { it.section.key == SectionKey.PLAN_OF_CARE }
        assertEquals(1, section.mustShow.size)
    }

    /** Only a code of the standard system, or a bare one, that the app knows is put in words. */
    @Test fun onlyKnownInterpretationCodesAreWorded() {
        val system = "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation"
        fun observation(coding: String) =
            """{"resourceType":"Observation","code":{"text":"K"},"interpretation":[{"coding":[$coding]}]}"""
        val rows = entries(
            "30954-2",
            observation("""{"system":"$system","code":"HH"}"""),
            observation("""{"code":"L"}"""),
            observation("""{"system":"http://example.org","code":"HH"}"""),
            observation("""{"system":"$system","code":"ZZ"}"""),
            observation("""{"system":"$system","code":"H","display":"Very high"}"""),
        )
        assertEquals(
            listOf(
                listOf("Critically high"), listOf("Low"), listOf("${Format.systemLabel("http://example.org")}|HH"),
                listOf("${Format.systemLabel(system)}|ZZ"), listOf("Very high"),
            ),
            rows.map { words(it, DetailKind.INTERPRETATION) },
        )
    }

    @Test fun aComponentWithNoValueIsNamed() {
        val row = entries(
            "8716-3",
            """{"resourceType":"Observation","code":{"text":"BP"},"component":[{"code":{"text":"Systolic"},"valueInteger":150},{"code":{"text":"Diastolic"}}]}""",
        ).single()
        assertEquals(listOf("Systolic: 150; Diastolic: No readable value"), words(row, DetailKind.VALUE))
    }

    @Test fun aReactionsSubstanceIsNotSaidTwice() {
        val rows = entries(
            "48765-2",
            """{"resourceType":"AllergyIntolerance","code":{"text":"Latex"},"reaction":[{"substance":{"text":"latex"},"manifestation":[{"text":"Rash"}]}]}""",
            """{"resourceType":"AllergyIntolerance","reaction":[{"substance":{"text":"Penicillin"},"manifestation":[{"text":"Rash"}]}]}""",
            """{"resourceType":"AllergyIntolerance","code":{"text":"Nuts"},"reaction":[{"substance":{"text":"Peanut"}}]}""",
        )
        assertEquals(listOf(listOf("Rash"), listOf("Rash"), emptyList()), rows.map { words(it, DetailKind.REACTIONS) })
        assertEquals(
            listOf(emptyList(), emptyList(), listOf("Peanut")),
            rows.map { words(it, DetailKind.REACTION_SUBSTANCE) },
        )
    }

    /** What the iOS app shows and Android did not. */
    @Test fun descriptionsAllergyTypeLotAndDoseNumberAreShown() {
        val impression = entries(
            "47420-5",
            """{"resourceType":"ClinicalImpression","status":"completed","description":"Walks with a frame"}""",
        ).single()
        assertEquals("Walks with a frame", impression.text)
        val allergy = entries(
            "48765-2", """{"resourceType":"AllergyIntolerance","type":"intolerance","code":{"text":"Lactose"}}""",
        ).single()
        assertEquals(listOf("intolerance"), allergy.details.single { it.kind.name == "TYPE" }.codes)
        val vaccine = entries(
            "11369-6",
            """{"resourceType":"Immunization","status":"completed","vaccineCode":{"text":"Example vaccine"},"lotNumber":"AB-12","protocolApplied":[{"doseNumberPositiveInt":2}]}""",
        ).single()
        assertEquals("2", vaccine.details.single { it.kind.name == "DOSE" }.value)
        assertEquals("AB-12", vaccine.details.single { it.kind.name == "LOT" }.value)
    }

    /** M-READ-1: an entry that cannot be found is on the page, even when nothing in the section is. */
    @Test fun brokenEntriesReachThePageWithTheNarrativeWhenNothingResolves() {
        for (code in listOf("10160-0", "48765-2")) {
            val summary = SummaryReader.open(
                Fixtures.bundle(
                    """{"code":{"coding":[{"system":"http://loinc.org","code":"$code"}]},
                        "entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:b"}],"text":{"div":"<div>Warfarin 5 mg daily</div>"}}""",
                ),
                1,
            )
            val page = OnePage.of(summary)
            val blocks = page.boxBlocks() + page.plans().flatMap { page.bodyBlocks(it).asSequence() }.toList()
            val rows = (page.boxSections + page.sections).first { it.section.code == code }.let { it.mustShow + it.others }
            assertEquals(2, rows.count { it == PdfRow.Item(Entry.NotFound) })
            assertTrue(PdfRow.Text("Warfarin 5 mg daily") in rows)
            assertTrue(PdfBlock.Row(PdfRow.Text("Warfarin 5 mg daily")) in blocks)
        }
    }

    @Test fun aNarrativeOutlastsTheCapsOnBrokenEntries() {
        val summary = SummaryReader.open(
            Fixtures.bundle(
                """{"code":{"coding":[{"system":"http://loinc.org","code":"47519-4"}]},
                    "entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:b"}],"text":{"div":"<div>Appendix removed</div>"}}""",
            ),
            1,
        )
        val page = OnePage.of(summary)
        val index = page.sections.indexOfFirst { it.section.key == SectionKey.PROCEDURES }
        val blocks = page.bodyBlocks(PdfPlan(8f, mapOf(index to Cap.Most(1))))
        assertTrue(PdfBlock.Row(PdfRow.Text("Appendix removed")) in blocks)
        assertTrue(PdfBlock.More(1) in blocks)
    }

    @Test fun theDocumentStatusIsRead() {
        val bytes = String(Fixtures.bundle(""))
            .replace(""""title":"Crafted",""", """"title":"Crafted","status":"entered-in-error",""")
        assertEquals("entered-in-error", SummaryReader.open(bytes.toByteArray(), 1).document.status)
    }

    /** A chain of roles that name each other is followed a few steps, not to the end of the stack. */
    @Test fun aLongChainOfRolesDoesNotOverflow() {
        val roles = (0 until 30_000).map {
            """{"fullUrl":"urn:uuid:p$it","resource":{"resourceType":"PractitionerRole","practitioner":{"reference":"urn:uuid:p${it + 1}"}}}"""
        }
        val bytes = String(Fixtures.bundle("", *roles.toTypedArray()))
            .replace(""""title":"Crafted",""", """"title":"Crafted","author":[{"reference":"urn:uuid:p0"}],""")
        assertEquals(emptyList<String>(), SummaryReader.open(bytes.toByteArray(), 1).document.authors)
    }
}
