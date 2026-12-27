// The cases every reader must agree on (spec/fixtures, at the repository root).
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test
import java.io.File

class SharedFixturesTest {
    // Unit tests run in the module's folder, two levels below the repository root.
    private val fixtures = Json.parseToJsonElement(File("../../spec/fixtures/readers.json").readText())
        .jsonObject
    private val cases = fixtures.getValue("cases") as JsonArray

    @Test fun subjectUsesUnicodeWhitespace() {
        for (check in fixtures.getValue("subjectChecks") as JsonArray) {
            val reference = check.jsonObject.getValue("reference")
            val bundle = Json.parseToJsonElement("""
                {"resourceType":"Bundle","type":"document","entry":[{"resource":{"resourceType":"Composition",
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":$reference}}}]}
            """)
            val accepted = check.jsonObject.getValue("accepted").jsonPrimitive.content.toBoolean()
            assertEquals(if (accepted) null else Refusal.NO_SUBJECT, IpsCheck.check(bundle))
        }
    }

    private val states = mapOf(
        SectionState.KNOWN to "known",
        SectionState.NONE_KNOWN to "none-known",
        SectionState.NOT_RECORDED to "not-recorded",
        SectionState.UNAVAILABLE to "unavailable",
        SectionState.MISSING to "omitted",
    )

    @Test fun bloodTypingIncludesAllFourMembers() {
        val results = Fixtures.open("IPS-examples-Bundle-01").sections.first { it.key == SectionKey.RESULTS }
        val panel = results.entries.filterIsInstance<Entry.Resolved>().single { it.text == "Blood typing" }
        val values = panel.details.single { it.kind == DetailKind.VALUE }.value.split("; ")
        assertEquals(listOf("Blood group A Rh(D) positive", "Positive", "Positive", "Negative"), values.map { it.substringAfter(": ") })
    }

    @Test fun everyCaseReadsAsTheOtherReadersReadIt() {
        assert(cases.isNotEmpty())
        for (case in cases.map { it as JsonObject }) {
            val name = case.getValue("name").jsonPrimitive.content
            val summary = SummaryReader.open(case.getValue("bundle").toString().toByteArray(), 1)
            val patient = case.getValue("patient").takeUnless { it == JsonNull }?.jsonPrimitive?.content
            assertEquals(name, patient, summary.patient?.name)
            for (key in listOf(SectionKey.MEDICATIONS, SectionKey.DEVICES)) {
                val expected = case[key.key] as? JsonArray ?: continue
                val section = summary.sections.first { it.key == key }
                assertEquals(name, SectionState.KNOWN, section.state)
                assertEquals(name, expected.map { it.jsonPrimitive.content }, section.entries.map { (it as Entry.Resolved).text })
            }
            (case["results"] as? JsonArray)?.let { expected ->
                val results = summary.sections.first { it.key == SectionKey.RESULTS }
                val row = results.entries.single() as Entry.Resolved
                assertEquals(name, expected.joinToString("; ") { it.jsonPrimitive.content }, row.details.single { it.kind == DetailKind.VALUE }.value)
            }
            val allergies = case["allergies"] as? JsonObject ?: continue
            val section = summary.sections.first { it.key == SectionKey.ALLERGIES }
            assertEquals(name, allergies.getValue("state").jsonPrimitive.content, states[section.state])
            assertEquals(
                name,
                (allergies.getValue("entries") as JsonArray).map { it.jsonPrimitive.content },
                section.entries.map { (it as Entry.Resolved).text },
            )
            val alert = allergies["alert"] as? JsonArray ?: continue
            assertEquals(
                name,
                alert.map { it.jsonPrimitive.content },
                summary.allergyAlert.highCriticality,
            )
        }
    }
}
