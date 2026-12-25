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
    private val cases = Json.parseToJsonElement(File("../../spec/fixtures/readers.json").readText())
        .jsonObject.getValue("cases") as JsonArray

    private val states = mapOf(
        SectionState.KNOWN to "known",
        SectionState.NONE_KNOWN to "none-known",
        SectionState.NOT_RECORDED to "not-recorded",
        SectionState.UNAVAILABLE to "unavailable",
        SectionState.MISSING to "omitted",
    )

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
