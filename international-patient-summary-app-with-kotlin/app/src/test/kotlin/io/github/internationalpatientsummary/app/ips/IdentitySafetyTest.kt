// Who a reference means, and what an emptyReason may claim (M-READ-1, M-VIEW-5).
package io.github.internationalpatientsummary.app.ips

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class IdentitySafetyTest {
    private val patientA =
        """{"fullUrl":"https://a.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","name":[{"family":"Alpha"}]}}"""
    private val patientB =
        """{"fullUrl":"https://b.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","name":[{"family":"Beta"}]}}"""

    private fun open(subject: String, entries: List<String>, composition: String = ""): Summary {
        val first = """{"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
            "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
            "subject":{"reference":"$subject"}$composition}}"""
        val bundle = """{"resourceType":"Bundle","type":"document",
            "entry":[${(listOf(first) + entries).joinToString(",")}]}"""
        return SummaryReader.open(bundle.toByteArray(), 1)
    }

    @Test fun anAmbiguousSubjectIsNobodyInEitherOrder() {
        for (patients in listOf(listOf(patientA, patientB), listOf(patientB, patientA))) {
            assertNull(open("Patient/7", patients).patient)
            assertEquals("Beta", open("https://b.example/fhir/Patient/7", patients).patient?.name)
        }
    }

    @Test fun aPatientAndAnAllergyContainedInTheCompositionResolve() {
        val summary = open(
            "#p",
            emptyList(),
            ""","contained":[{"resourceType":"Patient","id":"p","name":[{"family":"Inside"}]},
              {"resourceType":"AllergyIntolerance","id":"a","criticality":"high","code":{"text":"Test penicillin"}}],
            "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},"entry":[{"reference":"#a"}]}]""",
        )
        assertEquals("Inside", summary.patient?.name)
        val allergies = summary.sections.first { it.key == SectionKey.ALLERGIES }
        assertEquals(SectionState.KNOWN, allergies.state)
        assertEquals(listOf("Test penicillin"), allergies.entries.map { (it as Entry.Resolved).text })
    }

    @Test fun onlyAListEmptyReasonCodeCanStateAnAbsence() {
        val local = """{"system":"https://example.org/codes","code":"nilknown"}"""
        val withheld =
            """{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"withheld"}"""
        val patient = """{"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient"}}"""
        for (codings in listOf("$local,$withheld", "$withheld,$local", local)) {
            val section = ""","section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
                "emptyReason":{"coding":[$codings]}}]"""
            val summary = open("urn:uuid:p", listOf(patient), section)
            assertEquals(codings, SectionState.UNAVAILABLE, summary.sections.first { it.key == SectionKey.ALLERGIES }.state)
        }
    }
}
