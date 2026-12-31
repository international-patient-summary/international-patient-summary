// The one-page PDF's layout and drawing on the JVM (M-PDF-1, M-PDF-2): every example in
// three locales, and crafted summaries that trim and that run to a second page, drawn
// through a fake PdfSink, because the platform's PdfDocument is closed under Robolectric.
// The device test (OnePagePdfTest) covers the real PdfDocument.
package io.github.internationalpatientsummary.app

import android.app.Application
import android.content.Context
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import androidx.test.core.app.ApplicationProvider
import io.github.internationalpatientsummary.app.ips.AllergyAlert
import io.github.internationalpatientsummary.app.ips.Detail
import io.github.internationalpatientsummary.app.ips.DetailKind
import io.github.internationalpatientsummary.app.ips.DocumentInfo
import io.github.internationalpatientsummary.app.ips.Entry
import io.github.internationalpatientsummary.app.ips.Fixtures
import io.github.internationalpatientsummary.app.ips.Paper
import io.github.internationalpatientsummary.app.ips.PatientInfo
import io.github.internationalpatientsummary.app.ips.SafetyDocument
import io.github.internationalpatientsummary.app.ips.Section
import io.github.internationalpatientsummary.app.ips.SectionKey
import io.github.internationalpatientsummary.app.ips.SectionState
import io.github.internationalpatientsummary.app.ips.Summary
import io.github.internationalpatientsummary.app.ips.SummaryReader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.LocalDateTime
import java.util.Locale

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class OnePagePdfJvmTest {
    private val application: Application get() = ApplicationProvider.getApplicationContext()

    /** Records each page and draws it on a real bitmap canvas. */
    private class RecordingSink : PdfSink {
        val sizes = mutableListOf<Triple<Int, Int, Int>>()
        var closed = false
        val words = StringBuilder()

        /** Keeps the text the layout draws, so a test can read the page. */
        private inner class ReadableCanvas(bitmap: Bitmap) : Canvas(bitmap) {
            override fun drawText(text: CharSequence, start: Int, end: Int, x: Float, y: Float, paint: Paint) {
                words.append(text, start, end).append('\n')
            }

            override fun drawText(text: String, start: Int, end: Int, x: Float, y: Float, paint: Paint) {
                words.append(text, start, end).append('\n')
            }

            override fun drawTextRun(
                text: CharSequence, start: Int, end: Int, contextStart: Int, contextEnd: Int, x: Float, y: Float, isRtl: Boolean, paint: Paint,
            ) {
                words.append(text, start, end).append('\n')
            }

            override fun drawTextRun(
                text: CharArray, index: Int, count: Int, contextIndex: Int, contextCount: Int, x: Float, y: Float, isRtl: Boolean, paint: Paint,
            ) {
                words.appendRange(text, index, index + count).append('\n')
            }
        }

        override fun page(width: Int, height: Int, number: Int, draw: (Canvas) -> Unit) {
            sizes += Triple(width, height, number)
            draw(ReadableCanvas(Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)))
        }

        override fun bytes(): ByteArray = "%PDF-1.4\n".toByteArray()

        override fun close() {
            closed = true
        }
    }

    private fun inLocale(tag: String): Context {
        val configuration = Configuration(application.resources.configuration)
        configuration.setLocale(Locale.forLanguageTag(tag))
        return application.createConfigurationContext(configuration)
    }

    private fun make(tag: String, summary: Summary): Pair<MadePdf, RecordingSink> {
        val sink = RecordingSink()
        val pdf = OnePagePdf(inLocale(tag), summary, LocalDateTime.of(2026, 11, 26, 9, 30)) { sink }.make()
        return pdf to sink
    }

    @Test fun everyExampleIsDrawnOnOnePageInEachPaperAndDirection() {
        for ((tag, paper) in listOf("en-US" to Paper.LETTER, "en-GB" to Paper.A4, "ar" to Paper.A4)) {
            for (name in Fixtures.NAMES) {
                val (pdf, sink) = make(tag, Fixtures.open(name))
                assertEquals("$name $tag", paper, pdf.paper)
                // Robolectric's text metrics are not a device's, so the fit is the device test's;
                // here every page is drawn at the paper's size, in order.
                assertEquals("$name $tag", (1..pdf.pageCount).map { Triple(paper.width, paper.height, it) }, sink.sizes)
                assertTrue(sink.closed)
            }
        }
    }

    /** M-VIEW-2, M-VIEW-4, M-READ-1: what the page must say, in the app's words. */
    @Test fun thePageNamesTheStatusProhibitionsBrokenEntriesAndTheirNarrative() {
        val json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","status":"entered-in-error","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[
                  {"code":{"coding":[{"code":"10160-0"}]},"entry":[{"reference":"MedicationRequest/m"}]},
                  {"code":{"coding":[{"code":"48765-2"}]},"entry":[{"reference":"urn:uuid:gone"}],"text":{"div":"<div>Penicillin rash</div>"}},
                  {"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"DiagnosticReport/r"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"MedicationRequest","id":"m","status":"active","doNotPerform":true,
                "medicationCodeableConcept":{"text":"Aspirin"},"dosageInstruction":[{"text":"One daily"}]}},
              {"resource":{"resourceType":"DiagnosticReport","id":"r","result":[{"reference":"Observation/o"}]}},
              {"resource":{"resourceType":"Observation","id":"o","status":"preliminary","code":{"text":"Culture"}}}
            ]}
        """
        val (_, sink) = make("en-GB", SummaryReader.open(json.toByteArray(), 1))
        val page = sink.words.toString().replace(Regex("[\\s\\p{Cf}]+"), " ")
        for (words in listOf(
            "Document status: Entered in error", "Do not give", "Dosage: One daily", "Entry not found in this document",
            "Penicillin rash", "Culture: No readable value; Preliminary",
        )) {
            assertTrue("$words in $page", words in page)
        }
    }

    /** M-PDF-1: who has died, what the box may be missing, and a care plan's activities. */
    @Test fun thePageSaysWhoHasDiedWhatTheBoxMayMissAndTheActivities() {
        val (_, sink) = make("en-GB", SummaryReader.open(SafetyDocument.json.toByteArray(), 1))
        val page = sink.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        for (words in listOf(
            "Deceased 2 Jan 2026", "Not an allergy or alert: Asthma", "Entry not found in this document",
            "(Severe reaction)", "Reaction substance: Amoxicillin",
            "Activities: Do not do: Running (Not started); Walking (Scheduled); Activities that could not be shown: 1",
        )) {
            assertTrue("$words in $page", words in page)
        }
    }

    private fun withSection(code: String, references: String, resources: String): Summary {
        val json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"$code"}]},"entry":[$references]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},$resources
            ]}
        """
        return SummaryReader.open(json.toByteArray(), 1)
    }

    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun planOfCareKeepsTheEntireCurrentDoseWhenTrimmed() {
        val dose = "directions ".repeat(1200) + "DoseEnd"
        val summary = withSection(
            "18776-5", """{"reference":"MedicationRequest/a"},{"reference":"MedicationStatement/b"}""",
            """
            {"resource":{"resourceType":"MedicationRequest","id":"a","status":"active",
              "medicationCodeableConcept":{"text":"CurrentDrug"},"dosageInstruction":[{"text":"$dose"}]}},
            {"resource":{"resourceType":"MedicationStatement","id":"b","status":"stopped",
              "medicationCodeableConcept":{"text":"StoppedDrug"}}}
            """,
        )
        val (pdf, sink) = make("en-GB", summary)
        val text = sink.words.toString().replace(Regex("[\\s\\p{Cf}]+"), " ")
        assertTrue(pdf.fit.continued)
        assertTrue("CurrentDrug" in text)
        assertEquals(1200, Regex("directions").findAll(text).count())
        assertTrue("DoseEnd" in text)
        assertFalse("StoppedDrug" in text)
    }

    @Test fun reportPrintsDirectInlineAndLinkedResultsWithPrecision() {
        val summary = withSection(
            "30954-2", """{"reference":"DiagnosticReport/r"}""",
            """
            {"resource":{"resourceType":"DiagnosticReport","id":"r","conclusion":"Follow up","result":[{"reference":"Observation/p"}]}},
            {"resource":{"resourceType":"Observation","id":"p","code":{"text":"Panel"},"valueQuantity":{"value":4.00},
              "component":[{"code":{"text":"Part"},"valueQuantity":{"value":6.000}}],
              "hasMember":[{"reference":"Observation/m"}]}},
            {"resource":{"resourceType":"Observation","id":"m","code":{"text":"Member"},"valueQuantity":{"value":7.00}}}
            """,
        )
        val (_, sink) = make("en-GB", summary)
        val text = sink.words.toString().replace(Regex("[\\s\\p{Cf}]+"), " ")
        for (token in listOf("Follow up", "Panel: 4.00", "Part: 6.000", "Member: 7.00")) assertTrue(text, token in text)
    }

    @Test fun decisionsForecastsAndMultipleInterpretationsStayInPdf() {
        val summary = withSection(
            "42348-3", """{"reference":"Consent/c"},{"reference":"Consent/d"},{"reference":"Consent/e"}""",
            """
            {"resource":{"resourceType":"Consent","id":"c","category":[{"text":"Directive"}],
              "provision":{"type":"deny","code":[{"text":"Disclosure"}]}}},
            {"resource":{"resourceType":"Consent","id":"d","scope":{"text":"Records"},"provision":{"type":"permit"}}},
            {"resource":{"resourceType":"Consent","id":"e","scope":{"text":"Scope"},"provision":{"action":[{"text":"Access"}]}}}
            """,
        )
        val (_, decisions) = make("en-GB", summary)
        val text = decisions.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        for (token in listOf("Denied: Disclosure", "Permitted", "Consent: Access")) assertTrue(text, token in text)

        val forecast = withSection(
            "18776-5", """{"reference":"ImmunizationRecommendation/v"}""",
            """{"resource":{"resourceType":"ImmunizationRecommendation","id":"v","recommendation":[
              {"vaccineCode":[{"text":"Vaccine A"}],"forecastStatus":{"text":"Contraindicated"}}]}}""",
        )
        assertTrue("Vaccine A — Contraindicated" in make("en-GB", forecast).second.words.toString())
        val result = withSection(
            "30954-2", """{"reference":"Observation/o"}""",
            """{"resource":{"resourceType":"Observation","id":"o","code":{"text":"Test"},
              "valueQuantity":{"value":4.00},"interpretation":[{"text":"First"},{"text":"Second"}],
              "referenceRange":[{"text":"One"},{"text":"Two"}]}}""",
        )
        val words = make("en-GB", result).second.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        for (token in listOf("4.00", "Interpretation: First; Second", "Reference range: One", "Reference range: Two")) {
            assertTrue(words, token in words)
        }
    }

    @Test fun onlyTheMarkedAllergyHasPatientAttributionInPdf() {
        val summary = withSection(
            "48765-2", """{"reference":"AllergyIntolerance/a"},{"reference":"AllergyIntolerance/b"}""",
            """
            {"resource":{"resourceType":"AllergyIntolerance","id":"a","code":{"text":"Pollen"},"criticality":"high",
              "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}},
            {"resource":{"resourceType":"AllergyIntolerance","id":"b","code":{"text":"Pollen"},"criticality":"high"}}
            """,
        )
        val text = make("en-GB", summary).second.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        assertEquals(2, Regex("Pollen").findAll(text).count())
        assertEquals(1, Regex("Stated by the patient").findAll(text).count())
    }

    @Test fun onlyTheMarkedLinkedObservationHasPatientAttributionInPdf() {
        val summary = withSection(
            "30954-2", """{"reference":"DiagnosticReport/r"}""",
            """
            {"resource":{"resourceType":"DiagnosticReport","id":"r","status":"final","code":{"text":"Glucose report"},
              "result":[{"reference":"Observation/a"},{"reference":"Observation/b"}]}},
            {"resource":{"resourceType":"Observation","id":"a","status":"final","code":{"text":"Home glucose"},
              "valueQuantity":{"value":4.00,"unit":"mmol/L"},
              "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}},
            {"resource":{"resourceType":"Observation","id":"b","status":"final","code":{"text":"Lab glucose"},
              "valueQuantity":{"value":5.50,"unit":"mmol/L"}}}
            """,
        )
        val text = make("en-GB", summary).second.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        assertEquals(1, Regex("Stated by the patient").findAll(text).count())
        assertTrue(text, "Home glucose: 4.00 mmol/L (Stated by the patient)" in text)
        assertTrue(text, "Lab glucose: 5.50 mmol/L" in text)
        assertFalse(text, "Lab glucose: 5.50 mmol/L (Stated by the patient)" in text)
    }

    @Test fun aPatientReportedAbsenceKeepsItsSourceInTheBoxAndBody() {
        for ((section, type, code) in listOf(
            Triple("48765-2", "AllergyIntolerance", "429625007"),
            Triple("11450-4", "Condition", "160245001"),
        )) {
            val summary = withSection(
                section, """{"reference":"$type/a"}""",
                """
                {"resource":{"resourceType":"$type","id":"a","code":{"coding":[{"system":"http://snomed.info/sct","code":"$code"}]},
                  "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}}
                """,
            )
            val text = make("en-GB", summary).second.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
            assertTrue(text, "None known" in text)
            assertTrue(text, "Stated by the patient" in text)
        }
    }

    @Test fun labelsBothConditionAgesInPdf() {
        val (_, sink) = make("en-GB", SummaryReader.open(Fixtures.conditionAges(), 1))
        val text = sink.words.toString().replace(Regex("[\\s\\p{Cf}\\p{Z}]+"), " ")
        for (token in listOf("Onset: 2.00 years", "Ended: ≥ 5.50 years")) assertTrue(text, token in text)
    }

    @Test fun incompletePanelKeepsTimeAndOneNoticeInPdf() {
        val summary = SummaryReader.open(Fixtures.incompletePanel(), 1)
        val (_, sink) = make("en-GB", summary)
        val text = sink.words.toString().replace(Regex("[\\s\\p{Cf}]+"), " ")
        assertEquals(1, Regex("Entry not found in this document").findAll(text).count())
        for (token in listOf("08:09:10.0400", "2027-03-07", "2026-02 – 2026-03", "… – 2025-12")) assertTrue(text, token in text)
    }

    @Test fun anAllergyWrittenOnlyAsTextIsOnThePage() {
        val json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
                "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
                  "text":{"status":"additional","div":"<div>Penicillin: anaphylaxis</div>"}}]}},
              {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}}
            ]}
        """.trimIndent()
        val (_, sink) = make("en-GB", SummaryReader.open(json.toByteArray(), 1))
        val page = sink.words.toString()
        assertTrue(page, "Penicillin: anaphylaxis" in page)
        assertTrue(page, "No structured entries" in page)
        assertFalse(page, "Not recorded" in page)
    }

    /** As lines, each of which stays whole, and as one paragraph; with Android's own text layout, to wrap it. */
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun anAllergyTextLongerThanAPageRunsOnAndLosesNothing() {
        for ((separator, reaction) in listOf("\n" to " is severe", " " to "")) {
            val lines = (1..4000).map { "Allergy$it$reaction" }
            val base = crafted(current = 1, problems = 1)
            val allergies = Section(
                SectionKey.ALLERGIES, SectionKey.ALLERGIES.loinc, null, SectionState.NOT_RECORDED, emptyList(), lines.joinToString(separator),
            )
            val summary = Summary(
                base.id, base.bytes, base.patient, base.document, listOf(allergies) + base.sections.drop(1), base.allergyAlert,
            )
            val (pdf, sink) = make("en-GB", summary)
            assertTrue(pdf.fit.continued)
            // A layout draws only the lines inside the page.
            val drawn = sink.words.toString().replace(Regex("[\\s\\p{Cf}]+"), " ")
            assertEquals(emptyList<String>(), lines.filterNot { "$it " in drawn })
            assertTrue("Medicine 1 " in drawn)
        }
    }

    private fun crafted(current: Int, problems: Int): Summary {
        val medicines = (1..current).map {
            Entry.Resolved("MedicationStatement", "Medicine $it", listOf(Detail(DetailKind.STATUS, "active"), Detail(DetailKind.DOSAGE, "One tablet daily")), null)
        }
        val conditions = (1..problems).map {
            Entry.Resolved("Condition", "Condition $it", listOf(Detail(DetailKind.DATE, "20${10 + it % 15}-01-01")), null)
        }
        fun section(key: SectionKey, entries: List<Entry>, state: SectionState) = Section(key, key.loinc, null, state, entries, null)
        return Summary(
            id = 1,
            bytes = ByteArray(0),
            patient = PatientInfo("Pat Example", "1970-01-01", "female", emptyList()),
            document = DocumentInfo("Crafted", "2026-01-01", emptyList()),
            sections = listOf(
                section(SectionKey.ALLERGIES, emptyList(), SectionState.NONE_KNOWN),
                section(SectionKey.MEDICATIONS, medicines, SectionState.KNOWN),
                section(SectionKey.PROBLEMS, conditions, SectionState.KNOWN),
            ),
            allergyAlert = AllergyAlert(false, emptyList()),
        )
    }

    @Test fun aLongSummaryIsDrawnAndItsPagesCountedAsTheSinkSawThem() {
        val (pdf, sink) = make("en-GB", crafted(current = 3, problems = 150))
        assertEquals(pdf.pageCount, sink.sizes.size)
        assertTrue(sink.closed)
    }

    @Test fun tooManyCurrentMedicinesRunToASecondPageThatSaysSo() {
        val (pdf, sink) = make("en-GB", crafted(current = 150, problems = 10))
        assertTrue(pdf.fit.continued)
        assertTrue(pdf.pageCount >= 2)
        assertEquals((1..pdf.pageCount).toList(), sink.sizes.map { it.third })
    }

    @Test fun deceasedPatientCodedAbsentStateAndPatientStoryNarrativeRenderCleanly() {
        val absentEntry = Entry.Resolved("AllergyIntolerance", "No known allergies", emptyList(), SectionState.NONE_KNOWN)
        val summary = Summary(
            id = 2,
            bytes = ByteArray(0),
            patient = PatientInfo("Deceased Pat", "1945-06-07", "female", emptyList(), deceased = true),
            document = DocumentInfo("Summary", "2026-01-01", emptyList()),
            sections = listOf(
                Section(SectionKey.ALLERGIES, SectionKey.ALLERGIES.loinc, null, SectionState.NONE_KNOWN, listOf(absentEntry), null),
                Section(SectionKey.MEDICATIONS, SectionKey.MEDICATIONS.loinc, null, SectionState.NOT_RECORDED, emptyList(), null),
                Section(SectionKey.PROBLEMS, SectionKey.PROBLEMS.loinc, null, SectionState.MISSING, emptyList(), null),
                Section(SectionKey.PATIENT_STORY, SectionKey.PATIENT_STORY.loinc, null, SectionState.KNOWN, emptyList(), "Patient story narrative"),
            ),
            allergyAlert = AllergyAlert(false, emptyList()),
        )
        val (pdf, sink) = make("en-GB", summary)
        assertEquals(1, pdf.pageCount)
        assertTrue(sink.closed)
    }
}
