// Which open summaries are about the same person (spec M-PEOPLE-1). For
// display only: no document is merged or changed.
package io.github.internationalpatientsummary.app.ips

import java.text.Normalizer
import java.time.LocalDate
import java.util.Locale

object People {
    /**
     * The summaries grouped by person, each group in the order given. Given
     * newest first, the groups come in the order of their newest summary
     * (M-PEOPLE-2).
     *
     * Two summaries are the same person when their patients share an
     * identifier (the same system and value), or both have a name and a birth
     * date and these are the same ([nameKey]). The link is transitive.
     */
    fun group(summaries: List<Summary>): List<List<Summary>> {
        val parent = IntArray(summaries.size) { it }
        fun find(i: Int): Int {
            var root = i
            while (parent[root] != root) root = parent[root]
            var at = i
            while (parent[at] != root) at = parent[at].also { parent[at] = root }
            return root
        }
        fun union(a: Int, b: Int) {
            val ra = find(a)
            val rb = find(b)
            // The earlier one stays the root, so the order is kept.
            if (ra != rb) parent[maxOf(ra, rb)] = minOf(ra, rb)
        }
        val firstWithKey = HashMap<Key, Int>()
        summaries.forEachIndexed { index, summary ->
            keys(summary.patient).forEach { key ->
                val earlier = firstWithKey.putIfAbsent(key, index)
                if (earlier != null) union(earlier, index)
            }
        }
        val groups = LinkedHashMap<Int, MutableList<Summary>>()
        summaries.forEachIndexed { index, summary -> groups.getOrPut(find(index)) { ArrayList() }.add(summary) }
        return groups.values.toList()
    }

    /**
     * A name compared ignoring case, accents, width and spacing: compatibility
     * decomposed (NFKD), accents dropped, runs of white space made one space,
     * case folded including sharp s and final sigma as on iOS.
     */
    fun nameKey(name: String): String =
        Normalizer.normalize(name, Normalizer.Form.NFKD)
            .let(::withoutAccents)
            .replace(SPACES, " ")
            .trim()
            .lowercase(Locale.ROOT)
            .replace("ß", "ss")
            .replace('ς', 'σ')

    /**
     * [decomposed] without the marks that follow a Latin, Greek or Cyrillic letter. In
     * other scripts a mark can be a vowel, a tone or voicing (राम, रमा), so it is kept.
     */
    private fun withoutAccents(decomposed: String): String = buildString {
        var accented = false
        decomposed.codePoints().forEach { char ->
            if (!isMark(char)) accented = Character.UnicodeScript.of(char) in ACCENTED_SCRIPTS
            if (!isMark(char) || !accented) appendCodePoint(char)
        }
    }

    private fun isMark(char: Int): Boolean = when (Character.getType(char).toByte()) {
        Character.NON_SPACING_MARK, Character.COMBINING_SPACING_MARK, Character.ENCLOSING_MARK -> true
        else -> false
    }

    // Escaped control characters in either field cannot move the boundary between them.
    private sealed interface Key {
        data class Identifier(val system: String, val value: String) : Key
        data class NameAndBirthDate(val name: String, val birthDate: LocalDate) : Key
    }

    /** What links a patient to others; none for a summary whose patient does not resolve. */
    private fun keys(patient: PatientInfo?): Set<Key> {
        if (patient == null) return emptySet()
        val keys = HashSet<Key>()
        patient.identifiers.forEach { identifier ->
            // An identifier without a system names nothing in particular.
            val system = identifier.systemUri ?: return@forEach
            keys.add(Key.Identifier(system, identifier.value.trim()))
        }
        val name = patient.name?.let(::nameKey)?.takeIf { it.isNotEmpty() }
        // Require a full date that exists, so neither a partial one nor a mistyped one
        // merges distinct patients.
        val born = Format.calendarDay(patient.birthDate?.trim())
        if (name != null && born != null) keys.add(Key.NameAndBirthDate(name, born))
        return keys
    }

    private val ACCENTED_SCRIPTS =
        setOf(Character.UnicodeScript.LATIN, Character.UnicodeScript.GREEK, Character.UnicodeScript.CYRILLIC)
    private val SPACES = Regex("\\s+")
}
