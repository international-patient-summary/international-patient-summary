// M-VIEW-7 displayOf precedence, system labels, names, dates, ages, quantities, narrative.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.util.Locale

class FormatTest {
    private fun json(text: String): JsonElement = Json.parseToJsonElement(text)

    @Test fun yearZeroStaysAsWrittenWithoutAnAge() {
        for (date in listOf("0000", "0000-01", "0000-01-01")) {
            assertEquals(date, Format.date(date, Locale.US))
            assertNull(Format.ageText(date, LocalDate.of(2026, 12, 25), Locale.US))
        }
    }

    @Test fun displayPrefersCodingDisplayThenTextThenSystemAndCode() {
        assertEquals(
            "Asthma",
            Format.displayOf(json("""{"coding":[{"system":"http://snomed.info/sct","code":"195967001"},{"display":" Asthma "}],"text":"Wheezy"}""")),
        )
        assertEquals("Wheezy", Format.displayOf(json("""{"coding":[{"system":"http://snomed.info/sct","code":"195967001"}],"text":"Wheezy"}""")))
        assertEquals("SNOMED CT|195967001", Format.displayOf(json("""{"coding":[{"system":"http://snomed.info/sct","code":"195967001"}]}""")))
        assertEquals("http://example.org|x", Format.displayOf(json("""{"coding":[{"system":"http://example.org","code":"x"}]}""")))
        assertEquals("x", Format.displayOf(json("""{"coding":[{"code":"x"}]}""")))
        assertNull(Format.displayOf(json("""{}""")))
        assertNull(Format.displayOf(null))
    }

    @Test fun statusIsTheCodeNotAUri() {
        assertEquals("active", Format.statusCode(json("""{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/condition-clinical","code":"active"}]}""")))
        // The code comes first, so the screen can put it in the reader's language (as iOS does).
        assertEquals("confirmed", Format.statusCode(json("""{"coding":[{"code":"confirmed","display":"Confirmed"}],"text":"Sure"}""")))
        assertEquals("Confirmed", Format.statusCode(json("""{"coding":[{"display":"Confirmed"}],"text":"Sure"}""")))
        assertEquals("Sure", Format.statusCode(json("""{"text":"Sure"}""")))
        assertNull(Format.statusCode(null))
    }

    @Test fun systemLabels() {
        assertEquals("SNOMED CT", Format.systemLabel("http://snomed.info/sct"))
        assertEquals("NHS number", Format.systemLabel("https://fhir.nhs.uk/Id/nhs-number"))
        assertEquals("urn:oid:1.2.3", Format.systemLabel("urn:oid:1.2.3"))
        assertEquals("", Format.systemLabel(null))
    }

    @Test fun namesPreferOfficialThenUsual() {
        val names = json("""[{"use":"old","family":"Old"},{"use":"usual","given":["Sam"],"family":"Usual"},{"use":"official","text":" Dr Sam Official "}]""")
        assertEquals("Dr Sam Official", Format.humanName(names as kotlinx.serialization.json.JsonArray))
        assertEquals("Sam Usual", Format.humanName(json("""[{"use":"old","family":"Old"},{"use":"usual","given":["Sam"],"family":"Usual"}]""") as kotlinx.serialization.json.JsonArray))
        assertNull(Format.humanName(emptyList()))
    }

    @Test fun firstReadableNameInThePreferredCategory() {
        assertEquals("山田 太郎", Format.humanName(json("""[{"use":"official","text":" "},{"use":"official","text":"山田 太郎"},{"use":"usual","text":"Taro"}]""") as kotlinx.serialization.json.JsonArray))
        assertEquals("الحسن", Format.humanName(json("""[{"use":"old","text":"Former"},{"family":"الحسن"},{"text":"Later"}]""") as kotlinx.serialization.json.JsonArray))
        assertEquals("Former", Format.humanName(json("""[{"use":"official","prefix":["Dr"],"given":[" "],"suffix":["III"]},{"use":"maiden","family":"Former"}]""") as kotlinx.serialization.json.JsonArray))
    }

    @Test fun datesWriteTheMonthAsTextAndStayPartial() {
        assertEquals("2017", Format.date("2017", Locale.UK))
        assertEquals("Jan 2017", Format.date("2017-01", Locale.UK))
        assertEquals("12 Jan 2017", Format.date("2017-01-12", Locale.UK))
        assertEquals("Jan 12, 2017", Format.date("2017-01-12", Locale.US))
        val withTime = Format.date("2020-12-11T14:30:00+01:00", Locale.UK)!!
        assertTrue(withTime, withTime.startsWith("11 Dec 2020") && withTime.contains("14:30"))
        assertEquals("11 Dec 2020", Format.date("2020-12-11T14:30:00+01:00", Locale.UK, withTime = false))
        assertEquals("not a date", Format.date("not a date", Locale.UK))
        assertEquals("2023-02-31", Format.date("2023-02-31", Locale.UK))
        assertEquals("2017-12-", Format.date("2017-12-", Locale.UK))
        assertNull(Format.date(null, Locale.UK))
    }

    @Test fun datesUseTheLanguagesDigits() {
        // A date uses the same digits as the age beside it, which Android's
        // plurals write with the locale's own (M-I18N-2): Arabic-Indic in Egypt.
        for (tag in listOf("ar-EG", "fa", "ar", "en-GB")) {
            val locale = Locale.forLanguageTag(tag)
            val zero = String.format(locale, "%d", 0).single()
            val digits = (zero..zero + 9).toSet()
            for (value in listOf("1972", "1972-05", "1972-05-01", "2020-12-11T14:30:00+01:00")) {
                val written = Format.date(value, locale)!!
                assertTrue("$tag $value -> $written", written.filter { it.isDigit() }.all { it in digits })
            }
        }
        assertTrue(Format.date("1972-05-01", Locale.forLanguageTag("ar-EG"))!!.contains('\u0661'))
    }

    @Test fun noAgeIsGuessedFromAPartialInvalidOrFutureBirthDate() {
        val today = LocalDate.of(2026, 11, 16)
        assertNull(Format.ageText("1972-05", today, Locale.US))
        assertNull(Format.ageText("2023-02-31", today, Locale.US))
        assertNull(Format.ageText("2030-01-01", today, Locale.US))
        assertNull(Format.ageText(null, today, Locale.US))
    }

    @Test fun quantitiesAreWrittenAsGiven() {
        assertEquals("5.0 mg", Format.quantity(json("""{"value":5.0,"unit":"mg"}""")))
        assertEquals(
            "0.12345678901234567890 mmol/L",
            Format.quantity(json("""{"value":0.12345678901234567890,"unit":"mmol/L"}""")),
        )
        assertEquals("1.2300e-7", Format.quantity(json("""{"value":1.2300e-7}""")))
        assertEquals("<5 mmol/L", Format.quantity(json("""{"value":5,"comparator":"<","code":"mmol/L"}""")))
        assertEquals("12", Format.quantity(json("""{"value":12}""")))
        assertNull(Format.quantity(json("""{}""")))
    }

    /** The same cases as the iOS app's `FormatTests`. */
    @Test fun narrativeIsReadAsTheOtherAppReadsIt() {
        val cases = listOf(
            "<div>Allergies<p>Penicillin</p>Rash<h3>Notes</h3>None</div>" to
                "Allergies\nPenicillin\nRash\nNotes\nNone",
            "<table><caption>Results</caption><tr><th>Test</th><th>Value</th></tr><tr><td>Potassium</td><td>4.00 mmol/L</td></tr></table>" to
                "Results\nTest | Value\nPotassium | 4.00 mmol/L",
            "<dl><dt>Dose</dt><dd>5.0 mg</dd></dl><blockquote>Take with food</blockquote>" to
                "Dose\n5.0 mg\nTake with food",
            "<ul><li>Rash</li><li></li><li><p>Hives</p></li></ul>" to
                "• Rash\n• Hives",
            "a<!-- <p>hidden</p> -->b" to
                "ab",
            "<a title=\"x > y\" href='z'>shown</a>" to
                "shown",
            "<style>p { color: red }</style><SCRIPT>if (a < b) alert(1)</SCRIPT>text" to
                "text",
            "Sodium <5 mmol/L and > 3 &lt;b&gt;" to
                "Sodium <5 mmol/L and > 3 <b>",
            "&eacute;&alpha;&mu;&nbsp;&le;&#8805;&#x1F600;&apos;" to
                "éαμ ≤≥😀'",
            "a &unknown; b & c &#0; &#xD800;" to
                "a &unknown; b & c &#0; &#xD800;",
            "<pre>one\n two</pre>x\n  y" to
                "one\ntwo\nx y",
            "open <b never closed" to
                "open <b never closed",
        )
        for ((xhtml, text) in cases) assertEquals(text, Narrative.plainText(xhtml))
        // Broken markup costs no more than its length.
        val broken = Narrative.plainText("<b '".repeat(100_000))
        assertEquals(true, broken?.startsWith("<b '"))
    }

    @Test fun unclosedNarrativeMarkersPreserveFollowingText() {
        val broken = "<script><STYLE><!--".repeat(10_000)
        assertEquals("4.00", Narrative.plainText(broken + "<p>4.00</p>"))
        val mixed = "<script>A<style>hidden</STYLE>B<!--hidden-->C<style>hidden</style>D"
        assertEquals("ABCD", Narrative.plainText(mixed))
    }

    @Test fun narrativeBecomesPlainText() {
        val text = Narrative.plainText(
            """<div xmlns="http://www.w3.org/1999/xhtml"><script>alert(1)</script><p>Penicillin &amp; <b>amoxicillin</b></p><table><tr><td>A</td><td>B</td></tr></table><img src="http://x/y.png"/>&#233;</div>""",
        )
        assertEquals("Penicillin & amoxicillin\nA | B\né", text)
        assertNull(Narrative.plainText("<div> </div>"))
    }

    @Test fun aUnitWithNoValueIsNoQuantity() {
        fun quantity(json: String) = Format.quantity(kotlinx.serialization.json.Json.parseToJsonElement(json))
        org.junit.Assert.assertNull(quantity("""{"unit":"mg"}"""))
        org.junit.Assert.assertTrue(quantity("""{"value":5.0,"unit":"mg"}""")!!.startsWith("5.0"))
    }
}
