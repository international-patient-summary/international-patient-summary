// The Compose screens on the JVM (Robolectric): the smoke test's path without the
// share sheet (spec §9 step 1). Fictional bundled examples only.
package io.github.internationalpatientsummary.app

import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteractionsProvider
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.isHeading
import androidx.compose.ui.test.isSelectable
import androidx.compose.ui.test.isSelected
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.isRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.printToString
import android.os.Looper
import io.github.internationalpatientsummary.app.ips.Fixtures
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
// A tall phone, so the lazy list composes every row.
@Config(sdk = [36], qualifiers = "w411dp-h4000dp-xxhdpi")
class AppScreensTest {
    @get:Rule val compose = createEmptyComposeRule()

    @Before fun freshFileProvider() = resetFileProviderCache()

    private val context get() = ApplicationProvider.getApplicationContext<android.app.Application>()

    private fun text(id: Int, vararg args: Any): String = context.getString(id, *args)

    private fun SemanticsNodeInteractionsProvider.count(matcher: SemanticsMatcher): Int =
        onAllNodes(matcher).fetchSemanticsNodes().size

    /** Background work (IO, the writer thread) posts back to the main looper: keep idling it. */
    private fun waitFor(matcher: SemanticsMatcher, count: Int) {
        val end = System.nanoTime() + TIMEOUT * 1_000_000
        while (true) {
            shadowOf(Looper.getMainLooper()).idle()
            compose.waitForIdle()
            if (compose.count(matcher) == count) return
            check(System.nanoTime() < end) { "timed out; screen:\n" + compose.onAllNodes(isRoot()).let { r -> (0 until r.fetchSemanticsNodes().size).joinToString("\n----\n") { r[it].printToString(20) } } }
            Thread.sleep(20)
        }
    }

    @Test fun loadOpenAboutAndClearAll() {
        ActivityScenario.launch(MainActivity::class.java).use {
            compose.onNodeWithText(text(R.string.empty_title)).assertExists()
            compose.onNodeWithText(text(R.string.action_examples)).performClick()
            waitFor(isSelectable(), 5)
            assertEquals(3, compose.count(isSelectable() and hasText(MARTHA)))

            compose.onAllNodes(isSelectable() and hasText(MARTHA))[0].performClick()
            waitFor(hasContentDescription(text(R.string.alert_high_criticality, PENICILLIN), substring = true), 1)
            compose.onNodeWithText(text(R.string.patient_heading)).assertExists()

            compose.onNode(hasContentDescription(text(R.string.action_back))).performClick()
            compose.onNode(hasContentDescription(text(R.string.action_about))).performClick()
            compose.onNodeWithText(text(R.string.action_clear_all)).performClick()
            compose.onNode(hasText(text(R.string.clear_all_confirm)) and hasAnyAncestor(isDialog())).performClick()
            waitFor(hasText(text(R.string.empty_title)), 1)
            assertEquals(0, compose.count(isSelectable()))
            assertEquals(0, compose.count(isHeading() and hasText(MARTHA)))
        }
    }

    /** M-VIEW-2, M-VIEW-4: the status, a prohibition and a linked result are said in the app's words. */
    @Test fun aDocumentSaysWhatMustNotBeMisread() {
        val document = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition","status":"entered-in-error",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
             "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"10160-0"}]},"entry":[{"reference":"urn:uuid:m"}]},
                        {"code":{"coding":[{"system":"http://loinc.org","code":"30954-2"}]},"entry":[{"reference":"urn:uuid:r"}]}]}},
            {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}},
            {"fullUrl":"urn:uuid:m","resource":{"resourceType":"MedicationRequest","status":"active","doNotPerform":true,
             "medicationCodeableConcept":{"text":"Aspirin"}}},
            {"fullUrl":"urn:uuid:r","resource":{"resourceType":"DiagnosticReport","status":"final",
             "result":[{"reference":"urn:uuid:o"}]}},
            {"fullUrl":"urn:uuid:o","resource":{"resourceType":"Observation","status":"preliminary","code":{"text":"Culture"},
             "referenceRange":[{"text":"none seen"}]}}
            ]}
        """.trimIndent()
        val send = android.content.Intent(context, MainActivity::class.java)
            .setAction(android.content.Intent.ACTION_SEND).setType("text/plain")
            .putExtra(android.content.Intent.EXTRA_TEXT, document)
        ActivityScenario.launch<MainActivity>(send).use {
            val line = { label: Int, value: String -> text(R.string.detail_line, text(label), value) }
            waitFor(hasText(line(R.string.document_status, text(R.string.code_entered_in_error))), 1)
            waitFor(hasText(text(R.string.detail_not_to_be_given), substring = true), 1)
            val range = line(R.string.detail_reference_range, "none seen")
            val culture = "Culture: ${text(R.string.result_no_value)} ($range); ${text(R.string.code_preliminary)}"
            waitFor(hasText(culture, substring = true), 1)
        }
    }

    /** M-VIEW-1, M-VIEW-4: who has died, what the alert may be missing, and a care plan's activities. */
    @Test fun aSummarySaysWhoHasDiedWhatTheAlertMayMissAndTheActivities() {
        val send = android.content.Intent(context, MainActivity::class.java)
            .setAction(android.content.Intent.ACTION_SEND).setType("text/plain")
            .putExtra(android.content.Intent.EXTRA_TEXT, io.github.internationalpatientsummary.app.ips.SafetyDocument.json)
        ActivityScenario.launch<MainActivity>(send).use {
            val line = { label: Int, value: String -> text(R.string.detail_line, text(label), value) }
            val alert = { words: String -> hasContentDescription(words, substring = true) }
            waitFor(alert(text(R.string.alert_high_criticality, "Penicillins")), 1)
            waitFor(alert(text(R.string.alert_other_type, "Asthma")), 1)
            waitFor(alert(line(R.string.section_allergies, text(R.string.entry_not_found))), 1)
            val died = io.github.internationalpatientsummary.app.ips.Format.date(
                "2026-01-02", context.resources.configuration.locales[0],
            )!!
            waitFor(hasText(text(R.string.patient_deceased_on, died), substring = true), 1)
            val severe = "(${text(R.string.severity_severe)})"
            waitFor(hasText(line(R.string.detail_reactions, severe), substring = true), 1)
            waitFor(hasText(line(R.string.detail_reaction_substance, "Amoxicillin"), substring = true), 1)
            val refused = "${text(R.string.detail_not_to_be_done)}: Running (${text(R.string.code_not_started)})"
            val walking = "Walking (${text(R.string.code_scheduled)})"
            val activities = "$refused; $walking; ${text(R.string.activity_not_shown, "1")}"
            waitFor(hasText(line(R.string.detail_activities, activities), substring = true), 1)
        }
    }

    private fun loadExamples() {
        compose.onNodeWithText(text(R.string.action_examples)).performClick()
        waitFor(isSelectable(), 5)
    }

    @Test fun relationshipsAndForgettingAPerson() {
        ActivityScenario.launch(MainActivity::class.java).use {
            loadExamples()
            val options = hasContentDescription(text(R.string.people_options, MARTHA))
            compose.onNode(options).performClick()
            compose.onNodeWithText(text(R.string.people_relationship)).assertExists()
            compose.onNodeWithText(text(R.string.relationship_parent)).performClick()
            // The relationship is kept: the menu shows it chosen next time.
            compose.onNode(options).performClick()
            compose.onNode(hasText(text(R.string.relationship_parent)) and isSelected()).performClick()
            // Open a summary for Martha to verify the relationship badge and PDF share option.
            compose.onAllNodes(isSelectable() and hasText(MARTHA))[0].performClick()
            waitFor(hasText(text(R.string.patient_relationship, text(R.string.relationship_parent))), 1)
            compose.onAllNodes(hasText(text(R.string.narrative_show)))[0].performClick()
            compose.onNode(hasContentDescription(text(R.string.action_share))).performClick()
            compose.onNodeWithText(text(R.string.share_pdf)).performClick()
            compose.onNode(hasText(text(R.string.action_cancel)) and hasAnyAncestor(isDialog())).performClick()
            compose.onNode(hasContentDescription(text(R.string.action_back))).performClick()
            waitFor(isSelectable(), 5)
            compose.onNode(options).performClick()
            compose.onNodeWithText(text(R.string.people_forget)).performClick()
            // It says how many it deletes. Cancel first, then forget for real.
            compose.onNode(hasText(text(R.string.people_forget_count, 3), substring = true) and hasAnyAncestor(isDialog())).assertExists()
            compose.onNode(hasText(text(R.string.action_cancel)) and hasAnyAncestor(isDialog())).performClick()
            assertEquals(5, compose.count(isSelectable()))
            compose.onNode(options).performClick()
            compose.onNodeWithText(text(R.string.people_forget)).performClick()
            compose.onNode(hasText(text(R.string.people_forget_confirm)) and hasAnyAncestor(isDialog())).performClick()
            // Martha had three of the five summaries.
            waitFor(isSelectable(), 2)
        }
    }

    @Test fun shareAsksFirstThenOffersTheFileAndDeleteRemovesTheSummary() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            loadExamples()
            compose.onAllNodes(isSelectable() and hasText(MARTHA))[0].performClick()
            waitFor(hasContentDescription(text(R.string.alert_high_criticality, PENICILLIN), substring = true), 1)
            compose.onNode(hasContentDescription(text(R.string.action_share))).performClick()
            compose.onNodeWithText(text(R.string.share_file)).performClick()
            compose.onNode(hasText(text(R.string.share_confirm_action)) and hasAnyAncestor(isDialog())).performClick()
            // Wait for the IO coroutine to launch the share chooser, then deliver its activity result.
            var started: org.robolectric.shadows.ShadowActivity.IntentForResult? = null
            val end = System.nanoTime() + TIMEOUT * 1_000_000
            while (started == null && System.nanoTime() < end) {
                shadowOf(Looper.getMainLooper()).idle()
                compose.waitForIdle()
                scenario.onActivity { activity -> started = shadowOf(activity).nextStartedActivityForResult }
                if (started == null) Thread.sleep(20)
            }
            scenario.onActivity { activity ->
                val req = requireNotNull(started)
                shadowOf(activity).receiveResult(req.intent, android.app.Activity.RESULT_OK, null)
            }
            shadowOf(Looper.getMainLooper()).idle()
            // Delete this summary, from its own screen.
            compose.onNode(hasContentDescription(text(R.string.action_delete_summary))).performClick()
            waitFor(isSelectable(), 4)
        }
    }

    @Test fun anEmptyClipboardIsReportedAndDismissed() {
        ActivityScenario.launch(MainActivity::class.java).use {
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.problem_empty_clipboard)), 1)
            compose.onNode(hasText(text(R.string.problem_ok)) and hasAnyAncestor(isDialog())).performClick()
            waitFor(hasText(text(R.string.problem_empty_clipboard)), 0)
        }
    }

    @Test fun pastedTextFromTheClipboardOpensAsASummary() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(
                android.content.ClipData.newPlainText("summary", String(Fixtures.bytes("bundle-minimal"), Charsets.UTF_8)),
            )
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.patient_heading)), 1)
        }
    }

    @Test fun anUnresolvedEntryAndMissingAllergiesAreStatedOnTheSummary() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val bundle = Fixtures.bundle(
                """{"code":{"coding":[{"system":"http://loinc.org","code":"11450-4"}]},"entry":[{"reference":"Condition/nowhere"}]}""",
            )
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", String(bundle, Charsets.UTF_8)))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.entry_not_found)), 1)
            compose.onNode(hasContentDescription(text(R.string.alert_allergies_missing), substring = true)).assertExists()
        }
    }

    @Test fun directiveShowsTheRefusalAndItsScope() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", String(Fixtures.directive(), Charsets.UTF_8)))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.detail_line, text(R.string.detail_deny), "Disclosure"), substring = true), 1)
            compose.onNodeWithText("Records").assertExists()
        }
    }

    @Test fun labelsBothConditionAgesOnScreen() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", String(Fixtures.conditionAges(), Charsets.UTF_8)))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText("Example condition"), 1)
            for ((label, age) in listOf(R.string.detail_onset to "2.00", R.string.detail_abatement to "≥ 5.50")) {
                val line = context.getString(R.string.detail_line, text(label), "$age\u00a0years")
                compose.onNodeWithText(line, substring = true).assertExists()
            }
        }
    }

    @Test fun incompletePanelKeepsTimeAndOneNoticeOnScreen() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", String(Fixtures.incompletePanel(), Charsets.UTF_8)))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.entry_not_found)), 1)
            for (token in listOf("08:09:10.0400", "2027-03-07", "2026-02 – 2026-03", "… – 2025-12")) {
                compose.onNodeWithText(token, substring = true).assertExists()
            }
        }
    }

    @Test fun onlyTheMarkedLinkedObservationHasPatientAttributionOnScreen() {
        val json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"DiagnosticReport/r"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"DiagnosticReport","id":"r","status":"final","code":{"text":"Glucose report"},
                "result":[{"reference":"Observation/a"},{"reference":"Observation/b"}]}},
              {"resource":{"resourceType":"Observation","id":"a","status":"final","code":{"text":"Home glucose"},
                "valueQuantity":{"value":4.00,"unit":"mmol/L"},
                "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}},
              {"resource":{"resourceType":"Observation","id":"b","status":"final","code":{"text":"Lab glucose"},
                "valueQuantity":{"value":5.50,"unit":"mmol/L"}}}
            ]}
        """.trimIndent()
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", json))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            val label = text(R.string.entry_patient_stated)
            waitFor(hasText("Home glucose: 4.00\u00a0mmol/L ($label)", substring = true), 1)
            compose.onNodeWithText("Lab glucose: 5.50\u00a0mmol/L", substring = true).assertExists()
            assertEquals(0, compose.count(hasText("Lab glucose: 5.50\u00a0mmol/L ($label)", substring = true)))
        }
    }

    @Test fun anUnavailableSectionBareConsentDecisionAndRecordedDateRenderOnScreen() {
        val json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[
                  {"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
                   "emptyReason":{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"withheld"}]}},
                  {"code":{"coding":[{"system":"http://loinc.org","code":"11450-4"}]},
                   "entry":[{"reference":"Condition/c"}]},
                  {"code":{"coding":[{"system":"http://loinc.org","code":"42348-3"}]},
                   "entry":[{"reference":"Consent/k"}]}
                ]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"Condition","id":"c","code":{"text":"Asthma"},"recordedDate":"2026-01-15"}},
              {"resource":{"resourceType":"Consent","id":"k","status":"active","provision":{"type":"permit"}}}
            ]}
        """.trimIndent()
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", json))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText("Asthma"), 1)
            compose.onNodeWithText(text(R.string.state_unavailable), substring = true).assertExists()
            compose.onNodeWithText(text(R.string.detail_permit), substring = true).assertExists()
            compose.onNodeWithText("2026", substring = true).assertExists()
        }
    }

    @Test fun aSummaryWithNoPatientAndANarrativeOnlySectionSaysSo() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val bundle = Fixtures.bundle(
                """{"code":{"coding":[{"system":"http://loinc.org","code":"11450-4"}]},"text":{"status":"generated","div":"<div xmlns=\"http://www.w3.org/1999/xhtml\">Only a narrative</div>"}}""",
                subject = "Patient/elsewhere",
            )
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", String(bundle, Charsets.UTF_8)))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.patient_not_in_document)), 1)
            compose.onNodeWithText("Only a narrative").assertExists()
        }
    }

    @Test fun aDeceasedPatientNoneKnownSectionAndValueDetailRenderOnTheSummary() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val json = """
                {"resourceType":"Bundle","type":"document","entry":[
                  {"fullUrl":"urn:uuid:c","resource":{
                    "resourceType":"Composition",
                    "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                    "subject":{"reference":"urn:uuid:p"},
                    "section":[
                      {"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
                       "emptyReason":{"coding":[{"code":"nilknown"}]}},
                      {"code":{"coding":[{"system":"http://loinc.org","code":"30954-2"}]},
                       "entry":[{"reference":"urn:uuid:o1"},{"reference":"urn:uuid:o2"}]}
                    ]
                  }},
                  {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Late"}],"birthDate":"1940-02-03","deceasedBoolean":true}},
                  {"fullUrl":"urn:uuid:o1","resource":{"resourceType":"Observation","code":{"text":"Blood type"},"valueString":"O+"}},
                  {"fullUrl":"urn:uuid:o2","resource":{"resourceType":"Observation","valueString":"Uncoded"}}
                ]}
            """.trimIndent()
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("summary", json))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText(text(R.string.patient_heading)), 1)
            compose.onNodeWithText("O+", substring = true).assertExists()
            compose.onNodeWithText("Uncoded", substring = true).assertExists()

            // Sharing the one-page PDF on a single-person summary launches ShareFiles.pdfIntent directly.
            ShareFiles.pdfSink = {
                object : PdfSink {
                    override fun page(width: Int, height: Int, number: Int, draw: (android.graphics.Canvas) -> Unit) {
                        draw(android.graphics.Canvas(android.graphics.Bitmap.createBitmap(width, height, android.graphics.Bitmap.Config.ARGB_8888)))
                    }
                    override fun bytes(): ByteArray = "%PDF-1.4\n".toByteArray()
                    override fun close() = Unit
                }
            }
            try {
                compose.onNode(hasContentDescription(text(R.string.action_share))).performClick()
                compose.onNodeWithText(text(R.string.share_pdf)).performClick()
                var started: org.robolectric.shadows.ShadowActivity.IntentForResult? = null
                val end = System.nanoTime() + TIMEOUT * 1_000_000
                while (started == null && System.nanoTime() < end) {
                    shadowOf(Looper.getMainLooper()).idle()
                    compose.waitForIdle()
                    scenario.onActivity { activity -> started = shadowOf(activity).nextStartedActivityForResult }
                    if (started == null) Thread.sleep(20)
                }
                scenario.onActivity { activity ->
                    val req = requireNotNull(started)
                    shadowOf(activity).receiveResult(req.intent, android.app.Activity.RESULT_OK, null)
                }
                shadowOf(Looper.getMainLooper()).idle()
            } finally {
                ShareFiles.pdfSink = null
            }
        }
    }

    @Test fun pastingARefusedDocumentShowsTheRefusalCode() {
        ActivityScenario.launch(MainActivity::class.java).use {
            val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
            clipboard.setPrimaryClip(android.content.ClipData.newPlainText("bad", """{"resourceType":"Patient"}"""))
            compose.onNodeWithText(text(R.string.action_paste)).performClick()
            waitFor(hasText("not_a_bundle", substring = true), 1)
            compose.onNode(hasText(text(R.string.problem_ok)) and hasAnyAncestor(isDialog())).performClick()
        }
    }

    @Test fun importingFromTheDocumentPickerOpensThePickedFileAndIgnoresCancel() {
        val file = java.io.File(context.cacheDir, "picked-summary.json")
        context.assets.open("examples/bundle-minimal.json").use { input ->
            file.outputStream().use { input.copyTo(it) }
        }
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                compose.onNodeWithText(text(R.string.action_import)).performClick()
                scenario.onActivity { activity ->
                    val req = requireNotNull(shadowOf(activity).nextStartedActivityForResult)
                    shadowOf(activity).receiveResult(req.intent, android.app.Activity.RESULT_CANCELED, null)
                }
                shadowOf(Looper.getMainLooper()).idle()
                compose.waitForIdle()

                compose.onNodeWithText(text(R.string.action_import)).performClick()
                scenario.onActivity { activity ->
                    val req = requireNotNull(shadowOf(activity).nextStartedActivityForResult)
                    shadowOf(activity).receiveResult(
                        req.intent,
                        android.app.Activity.RESULT_OK,
                        android.content.Intent().setData(android.net.Uri.fromFile(file)),
                    )
                }
                waitFor(hasText(text(R.string.patient_heading)), 1)
            }
        } finally {
            file.delete()
        }
    }

    private companion object {
        const val TIMEOUT = 10_000L
        const val MARTHA = "Martha DeLarosa"
        const val PENICILLIN = "Substance with penicillin structure (substance)"
    }
}

/** A tablet or unfolded foldable: the list and the open summary side by side (M-TAB-*). */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36], qualifiers = "w1100dp-h3000dp-mdpi")
class TwoPaneScreensTest {
    @get:Rule val compose = createEmptyComposeRule()

    private val context get() = ApplicationProvider.getApplicationContext<android.app.Application>()

    @Before fun freshFileProvider() = resetFileProviderCache()

    private fun text(id: Int, vararg args: Any): String = context.getString(id, *args)

    private fun waitFor(matcher: SemanticsMatcher, count: Int) {
        val end = System.nanoTime() + 10_000_000_000L
        while (true) {
            shadowOf(Looper.getMainLooper()).idle()
            compose.waitForIdle()
            if (compose.onAllNodes(matcher).fetchSemanticsNodes().size == count) return
            check(System.nanoTime() < end) { "timed out waiting for $count of $matcher" }
            Thread.sleep(20)
        }
    }

    @Test fun theListAndTheOpenSummaryShowTogetherAndAboutReplacesBoth() {
        ActivityScenario.launch(MainActivity::class.java).use {
            compose.onNodeWithText(text(R.string.action_examples)).performClick()
            waitFor(isSelectable(), 5)
            compose.onAllNodes(isSelectable() and hasText("Martha DeLarosa"))[0].performClick()
            // The list stays while the summary is open beside it.
            waitFor(hasText(text(R.string.patient_heading)), 1)
            assertEquals(5, compose.onAllNodes(isSelectable()).fetchSemanticsNodes().size)
            compose.onNode(hasContentDescription(text(R.string.action_about))).performClick()
            compose.onNodeWithText(text(R.string.action_clear_all)).assertExists()
        }
    }
}
