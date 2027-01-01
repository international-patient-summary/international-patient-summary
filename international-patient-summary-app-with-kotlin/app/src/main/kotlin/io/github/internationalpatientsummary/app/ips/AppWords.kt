// The app's own words within a value the document supplies ("10 mg, 2 times every 1 week"):
// the reader marks each as a key and its arguments, and whoever shows the value words
// them in the reader's language (M-I18N-1).
package io.github.internationalpatientsummary.app.ips

import android.icu.text.MeasureFormat
import android.icu.util.Measure
import android.icu.util.MeasureUnit
import java.util.Locale

object AppWords {
    // Private-use characters; a span that is not one of the app's keys is left as written.
    private val OPEN = Char(0xE000)
    private val SEPARATOR = Char(0xE001)
    private val CLOSE = Char(0xE002)
    private val MARKED = Regex("$OPEN([^$OPEN$CLOSE]*)$CLOSE")
    private val KEYS = setOf(
        "frequency", "asNeeded", "severity", "interpretation", "status", "noValue", "doNotGive", "doNotDo",
        "notStated", "partNotRead", "activitiesNotShown",
    )

    fun token(key: String, vararg arguments: String): String =
        (listOf(key) + arguments).joinToString(SEPARATOR.toString(), OPEN.toString(), CLOSE.toString())

    /** [value] with each mark replaced by the words [words] gives for it. */
    fun render(value: String, words: (key: String, arguments: List<String>) -> String): String =
        if (OPEN !in value) {
            value
        } else {
            MARKED.replace(value) { match ->
                val parts = match.groupValues[1].split(SEPARATOR)
                if (parts[0] in KEYS) words(parts[0], parts.drop(1)) else match.value
            }
        }

    /** The web viewer's US English, for tests and for anything not shown to a reader. */
    fun english(value: String): String = render(value) { key, arguments ->
        val first = arguments.firstOrNull().orEmpty()
        when (key) {
            "frequency" ->
                "$first ${if (first == "1") "time" else "times"} every ${englishPeriod(arguments[1], arguments[2])}"
            "asNeeded" -> "as needed"
            "severity" -> SEVERITIES[first] ?: first
            "interpretation" -> INTERPRETATIONS[first] ?: first
            "status" -> STATUSES[first] ?: first
            "noValue" -> "No readable value"
            "doNotGive" -> "Do not give"
            "doNotDo" -> "Do not do"
            "notStated" -> "Not stated"
            "partNotRead" -> "Part of this entry could not be read"
            else -> "Activities that could not be shown: $first"
        }
    }

    private fun englishPeriod(period: String, unit: String): String {
        val noun = TIME_UNITS[unit]?.first
        val count = period.toIntOrNull()
        return if (noun == null || count == null) "$period $unit" else "$count $noun${if (count == 1) "" else "s"}"
    }

    /** FHIR time units (UCUM), with their English and platform words. */
    internal val TIME_UNITS: Map<String, Pair<String, () -> MeasureUnit>> = mapOf(
        "s" to ("second" to { MeasureUnit.SECOND }),
        "min" to ("minute" to { MeasureUnit.MINUTE }),
        "h" to ("hour" to { MeasureUnit.HOUR }),
        "d" to ("day" to { MeasureUnit.DAY }),
        "wk" to ("week" to { MeasureUnit.WEEK }),
        "mo" to ("month" to { MeasureUnit.MONTH }),
        "a" to ("year" to { MeasureUnit.YEAR }),
    )

    val SEVERITIES = mapOf("mild" to "Mild reaction", "moderate" to "Moderate reaction", "severe" to "Severe reaction")

    /** Interpretation codes the app has words for (the web viewer's `interpretation` messages). */
    val INTERPRETATIONS = mapOf(
        "N" to "Normal", "A" to "Abnormal", "AA" to "Critically abnormal", "H" to "High", "HH" to "Critically high",
        "HU" to "Significantly high", "L" to "Low", "LL" to "Critically low", "LU" to "Significantly low",
        "POS" to "Positive", "NEG" to "Negative", "IND" to "Indeterminate", "DET" to "Detected", "ND" to "Not detected",
        "U" to "Significant change up", "D" to "Significant change down", "B" to "Better", "W" to "Worse",
        "S" to "Susceptible", "R" to "Resistant", "I" to "Intermediate",
    )

    private val STATUSES = mapOf(
        "active" to "Active", "cancelled" to "Cancelled", "completed" to "Completed", "draft" to "Draft",
        "entered-in-error" to "Entered in error", "in-progress" to "In progress", "not-started" to "Not started",
        "on-hold" to "On hold", "revoked" to "Revoked", "scheduled" to "Scheduled", "stopped" to "Stopped",
        "unknown" to "Unknown",
    )
}

/** "1 week", "8 hours": a whole period of a FHIR time unit in the reader's words; any other as written. */
fun periodWords(period: String, unit: String, locale: Locale): String {
    val measure = AppWords.TIME_UNITS[unit]?.second
    val count = period.toIntOrNull()
    if (measure == null || count == null) return "$period $unit"
    return MeasureFormat.getInstance(locale, MeasureFormat.FormatWidth.WIDE).format(Measure(count, measure()))
}
