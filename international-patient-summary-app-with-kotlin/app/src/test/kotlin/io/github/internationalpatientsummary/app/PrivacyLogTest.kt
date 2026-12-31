// Q3 (M-PRIV-4): errors, refusals and output never quote or log patient data.
package io.github.internationalpatientsummary.app

import android.app.Application
import android.graphics.Bitmap
import android.graphics.Canvas
import androidx.test.core.app.ApplicationProvider
import io.github.internationalpatientsummary.app.ips.RefusedException
import io.github.internationalpatientsummary.app.ips.SummaryReader
import org.junit.Assert.assertFalse
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowLog
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.PrintStream
import java.nio.file.Files
import java.time.LocalDateTime
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class PrivacyLogTest {
    private val canaries = listOf("CanaryFamilyName", "CANARY-ID-998877", "CanaryAllergen", "9876.5400")

    private val canaryBundle = """
        {
          "resourceType": "Bundle",
          "type": "document",
          "entry": [
            {
              "fullUrl": "urn:uuid:c",
              "resource": {
                "resourceType": "Composition",
                "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
                "subject": { "reference": "urn:uuid:p" },
                "section": [
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "48765-2" }] },
                    "entry": [{ "reference": "urn:uuid:a" }]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "30954-2" }] },
                    "entry": [{ "reference": "urn:uuid:o" }]
                  }
                ]
              }
            },
            {
              "fullUrl": "urn:uuid:p",
              "resource": {
                "resourceType": "Patient",
                "name": [{ "family": "CanaryFamilyName" }],
                "identifier": [{ "system": "urn:example", "value": "CANARY-ID-998877" }]
              }
            },
            {
              "fullUrl": "urn:uuid:a",
              "resource": {
                "resourceType": "AllergyIntolerance",
                "criticality": "high",
                "code": { "text": "CanaryAllergen" },
                "patient": { "reference": "urn:uuid:p" }
              }
            },
            {
              "fullUrl": "urn:uuid:o",
              "resource": {
                "resourceType": "Observation",
                "status": "final",
                "code": { "text": "Glucose" },
                "valueQuantity": { "value": 9876.5400, "unit": "mg/dL" }
              }
            }
          ]
        }
    """.trimIndent()

    @Test fun logsRefusalsAndStoreErrorsNeverContainPatientData() {
        val outBuf = ByteArrayOutputStream()
        val errBuf = ByteArrayOutputStream()
        val prevOut = System.out
        val prevErr = System.err
        val texts = mutableListOf<String>()
        val dir = Files.createTempDirectory("ips-privacy-").toFile()

        try {
            System.setOut(PrintStream(outBuf, true, Charsets.UTF_8))
            System.setErr(PrintStream(errBuf, true, Charsets.UTF_8))

            val summary = SummaryReader.open(canaryBundle.toByteArray(), 1L)
            val app = ApplicationProvider.getApplicationContext<Application>()
            val sink = object : PdfSink {
                override fun page(width: Int, height: Int, number: Int, draw: (Canvas) -> Unit) {
                    draw(Canvas(Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)))
                }

                override fun bytes(): ByteArray = "%PDF-1.4\n".toByteArray()
                override fun close() = Unit
            }
            OnePagePdf(app, summary, LocalDateTime.of(2026, 12, 7, 12, 0)) { sink }.make()

            val badInputs = listOf(
                """{"patient":"${canaries.joinToString(" ")}" """,
                canaryBundle.replace("\"document\"", "\"collection\""),
                canaryBundle.replace("\"60591-5\"", "\"00000-0\""),
            )
            for (bad in badInputs) {
                try {
                    SummaryReader.open(bad.toByteArray(), 2L)
                } catch (e: RefusedException) {
                    texts += listOfNotNull(e.refusal.code, e.refusal.pointer, e.message, e.toString())
                }
            }

            val aes = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
            val keys = object : KeyProvider {
                override fun key(): SecretKey = aes
                override fun delete() = Unit
            }
            val store = EncryptedStore(dir, keys)
            store.beforeWrite = { throw java.io.IOException("disk full") }
            try {
                store.save(StoreIndex(2L, listOf(StoreIndex.Entry(1L, Relationship.NONE))), mapOf(1L to summary.bytes))
            } catch (e: Exception) {
                texts += listOfNotNull(e.message, e.toString())
            }
            store.deleteTree = { false }
            try {
                store.clear()
            } catch (e: Exception) {
                texts += listOfNotNull(e.message, e.toString())
            }
        } finally {
            System.setOut(prevOut)
            System.setErr(prevErr)
            dir.deleteRecursively()
        }

        // Under Robolectric android.util.Log goes to ShadowLog, never to standard output.
        val logged = ShadowLog.getLogs().map { "${it.tag} ${it.msg} ${it.throwable?.stackTraceToString().orEmpty()}" }
        val captured =
            (texts + logged + outBuf.toString(Charsets.UTF_8) + errBuf.toString(Charsets.UTF_8)).joinToString("\n")
        for (canary in canaries) {
            assertFalse("leaked $canary", captured.contains(canary))
        }
    }
}
