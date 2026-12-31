// The cases every reader must agree on (spec/fixtures, at the repository root).
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class SharedFixturesTest {
    // Unit tests run in the module's folder, two levels below the repository root.
    private val fixtures = Json.parseToJsonElement(File("../../spec/fixtures/readers.json").readText())
        .jsonObject
    private val cases = fixtures.getValue("cases") as JsonArray

    @Test fun jsonBoundariesAgreeBeforeTheBundleCheck() {
        for (probe in fixtures.getValue("jsonChecks") as JsonArray) {
            val text = probe.jsonObject.getValue("text").jsonPrimitive.content
            val accepted = probe.jsonObject.getValue("accepted").jsonPrimitive.content.toBoolean()
            val refusal = assertThrows(RefusedException::class.java) { IpsCheck.parse(text.toByteArray()) }.refusal
            assertEquals(probe.jsonObject.getValue("name").jsonPrimitive.content,
                if (accepted) Refusal.NOT_A_BUNDLE else Refusal.NOT_JSON, refusal)
        }
    }

    @Test fun namesGroupWithTheSameFullBirthDate() {
        for (pair in fixtures.getValue("nameChecks") as JsonArray) {
            val left = pair.jsonObject.getValue("left").jsonPrimitive.content
            val right = pair.jsonObject.getValue("right").jsonPrimitive.content
            val same = pair.jsonObject.getValue("same").jsonPrimitive.content.toBooleanStrict()
            val patients = listOf(left, right, right).mapIndexed { index, name ->
                val date = if (index == 2) "2000-01-02" else "2000-01-01"
                Summary(index.toLong(), byteArrayOf(), PatientInfo(name, date, null, emptyList()),
                    DocumentInfo(null, null, emptyList()), emptyList(), AllergyAlert(false, emptyList()))
            }
            assertEquals(left, if (same) 2 else 3, People.group(patients).size)
        }
    }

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
            (case["narratives"] as? JsonArray)?.let { expected ->
                assertEquals(name, expected.map { it.jsonPrimitive.content }, summary.sections.mapNotNull { it.narrative })
            }
            (case["authors"] as? JsonArray)?.let { expected ->
                assertEquals(name, expected.map { it.jsonPrimitive.content }, summary.document.authors)
            }
            (case["identifierLabels"] as? JsonArray)?.let { expected ->
                val labels = summary.patient?.identifiers?.map { it.type ?: it.system }
                assertEquals(name, expected.map { it.jsonPrimitive.content }, labels)
            }
            for (key in listOf(SectionKey.MEDICATIONS, SectionKey.DEVICES, SectionKey.ALERTS, SectionKey.PLAN_OF_CARE)) {
                val expected = case[key.key] as? JsonArray ?: continue
                val section = summary.sections.first { it.key == key }
                assertEquals(name, SectionState.KNOWN, section.state)
                assertEquals(name, expected.map { it.jsonPrimitive.content }, section.entries.map { (it as Entry.Resolved).text })
            }
            (case["results"] as? JsonArray)?.let { expected ->
                val results = summary.sections.first { it.key == SectionKey.RESULTS }
                val row = results.entries.single() as Entry.Resolved
                assertEquals(name, case["unresolvedResults"]?.jsonPrimitive?.content?.toInt() ?: 0, row.unresolvedResults)
                assertEquals(name, expected.joinToString("; ") { it.jsonPrimitive.content }, row.details.single { it.kind == DetailKind.VALUE }.value)
                (case["resultsPatientAsserted"] as? JsonArray)?.let { flags ->
                    assertEquals(name, false, row.patientAsserted)
                    assertEquals(
                        name,
                        flags.map { it.jsonPrimitive.content.toBooleanStrict() },
                        row.resultValues.map { it.patientAsserted },
                    )
                }
            }
            (case["consent"] as? JsonArray)?.let { expected ->
                val row = summary.sections.first { it.key == SectionKey.ADVANCE_DIRECTIVES }.entries.single() as Entry.Resolved
                val decisions = row.details.filter { it.kind in setOf(DetailKind.PERMIT, DetailKind.DENY, DetailKind.CONSENT) }
                assertEquals(name, expected.map { it.jsonPrimitive.content }, decisions.map { it.kind.name.lowercase() + " " + it.value })
            }
            (case["periods"] as? JsonArray)?.let { expected ->
                val rows = summary.sections.flatMap { it.entries }.filterIsInstance<Entry.Resolved>()
                val dates = rows.map { row -> row.details.single { it.kind == DetailKind.DATE } }
                assertEquals(name, expected.map { it.jsonPrimitive.content }, dates.map { it.displayValue(java.util.Locale.US) })
                assertEquals(name, listOf("2014", null, "2020"), dates.map { it.sortDate })
            }
            (case["timing"] as? JsonArray)?.let { expected ->
                val rows = summary.sections.filter { it.key == SectionKey.PROBLEMS || it.key == SectionKey.ALLERGIES }
                    .flatMap { it.entries }
                val actual = rows.map { row ->
                    (row as Entry.Resolved).details.filter { it.kind == DetailKind.ONSET || it.kind == DetailKind.ABATEMENT }
                        .map { it.value.filterNot(Char::isWhitespace) }
                }
                assertEquals(name, expected.map { pair ->
                    (pair as JsonArray).map { it.jsonPrimitive.content.filterNot(Char::isWhitespace) }
                }, actual)
            }
            (case["documentStatus"])?.let { assertEquals(name, it.jsonPrimitive.content, summary.document.status) }
            (case["notToBeDone"] as? JsonObject)?.forEach { (key, flags) ->
                val section = summary.sections.first { it.key?.key == key }
                val marked = section.entries.map { entry ->
                    (entry as Entry.Resolved).details.any { it.kind.name.startsWith("NOT_TO_BE_") }
                }
                assertEquals(name, (flags as JsonArray).map { it.jsonPrimitive.content.toBooleanStrict() }, marked)
            }
            val words = listOf("resultNames", "resultRanges").flatMap { (case[it] as? JsonArray).orEmpty() }
            if (words.isNotEmpty()) {
                val row = summary.sections.first { it.key == SectionKey.RESULTS }.entries.first() as Entry.Resolved
                val value = row.details.single { it.kind == DetailKind.VALUE }.value
                words.forEach { assertTrue("$name: $value", it.jsonPrimitive.content in value) }
            }
            (case["dosageLines"] as? JsonArray)?.let { expected ->
                val rows = summary.sections.first { it.key == SectionKey.MEDICATIONS }.entries.map { it as Entry.Resolved }
                val lines = rows.map { row ->
                    row.details.filter { it.kind == DetailKind.DOSAGE }.map { AppWords.english(it.value).replace('\u00a0', ' ') }
                }
                assertEquals(name, expected.map { list -> (list as JsonArray).map { it.jsonPrimitive.content } }, lines)
                val incomplete = rows.map { row -> row.details.any { it.kind == DetailKind.DOSAGE_INCOMPLETE } }
                val flags = (case["dosageIncomplete"] as JsonArray).map { it.jsonPrimitive.content.toBooleanStrict() }
                assertEquals(name, flags, incomplete)
            }
            fun first(key: SectionKey, kind: DetailKind): String {
                val row = summary.sections.first { it.key == key }.entries.first() as Entry.Resolved
                return AppWords.english(row.details.firstOrNull { it.kind == kind }?.value.orEmpty())
            }
            (case["activities"] as? JsonArray)?.let { expected ->
                val section = summary.sections.first { it.key == SectionKey.PLAN_OF_CARE }
                val actual = section.entries.flatMap { (it as Entry.Resolved).details }
                    .filter { it.kind == DetailKind.ACTIVITIES }.map { AppWords.english(it.value) }
                assertEquals(name, expected.map { it.jsonPrimitive.content }, actual)
            }
            case["reactionSubstances"]?.let { expected ->
                assertEquals(name, expected.jsonPrimitive.content, first(SectionKey.ALLERGIES, DetailKind.REACTION_SUBSTANCE))
            }
            (case["unresolvedSafety"] as? JsonObject)?.forEach { (key, count) ->
                val actual = summary.allergyAlert.unresolved.count { it.key == key }
                assertEquals(name, count.jsonPrimitive.content.toInt(), actual)
            }
            (case["otherSafetyEntries"] as? JsonArray)?.let { expected ->
                assertEquals(name, expected.map { it.jsonPrimitive.content }, summary.allergyAlert.others.map { it.text })
            }
            (case["resultText"] as? JsonArray)?.let { expected ->
                val value = first(SectionKey.RESULTS, DetailKind.VALUE)
                expected.forEach { assertTrue("$name: $value", it.jsonPrimitive.content in value) }
            }
            val allergies = case["allergies"] as? JsonObject ?: continue
            val section = summary.sections.first { it.key == SectionKey.ALLERGIES }
            assertEquals(name, allergies.getValue("state").jsonPrimitive.content, states[section.state])
            assertEquals(
                name,
                (allergies.getValue("entries") as JsonArray).map { it.asString() },
                section.entries.map { (it as Entry.Resolved).text },
            )
            (allergies["patientAsserted"] as? JsonArray)?.let { flags ->
                val expected = flags.map { it.jsonPrimitive.content.toBooleanStrict() }
                assertEquals(name, expected, section.entries.map { (it as Entry.Resolved).patientAsserted })
                assertEquals(name, expected, summary.allergyAlert.highCriticality.map { it.patientAsserted })
            }
            val alert = allergies["alert"] as? JsonArray ?: continue
            assertEquals(
                name,
                alert.map { it.asString() ?: "AllergyIntolerance" },
                summary.allergyAlert.highCriticality.map { it.alertName },
            )
        }
    }
}
