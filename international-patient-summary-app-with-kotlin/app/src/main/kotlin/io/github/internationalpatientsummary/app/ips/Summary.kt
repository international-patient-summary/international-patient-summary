// What the app shows of a checked document (spec §3.2, §4.2). Built once, on
// opening, by SummaryReader; the screens only lay it out.
package io.github.internationalpatientsummary.app.ips

/** An open summary: the exact bytes it was opened from, and what they say. */
class Summary(
    /** Its id on this device, kept across launches by the encrypted store (M-STORE-1); never shown or shared. */
    val id: Long,
    /** The exact bytes it was opened from, for Share (M-SHARE-1). */
    val bytes: ByteArray,
    /** The subject, or null when the Composition's subject does not resolve (M-READ-2). */
    val patient: PatientInfo?,
    val document: DocumentInfo,
    val sections: List<Section>,
    val allergyAlert: AllergyAlert,
) {
    /** The same summary under another id, when its own is already taken (M-STORE-5). */
    fun withId(id: Long): Summary = Summary(id, bytes, patient, document, sections, allergyAlert)

    /** What the list shows first (M-LIST-1): the patient's name, else the document title. */
    val listTitle: String? get() = patient?.name ?: document.title
}

data class PatientInfo(
    val name: String?,
    /** As written: "1972-05-01", or a partial date. */
    val birthDate: String?,
    /** The FHIR code: male, female, other, unknown (or whatever the document says). */
    val gender: String?,
    val identifiers: List<IdentifierLabel>,
    val deceased: Boolean = false,
)

/**
 * One identifier: [system] is the label to show; [systemUri] is the system as
 * written, for telling people apart (M-PEOPLE-1), or null when it has none.
 */
data class IdentifierLabel(val system: String, val value: String, val type: String?, val systemUri: String? = null)

data class DocumentInfo(val title: String?, val date: String?, val authors: List<String>)

/** The banner alert (M-VIEW-1): high-criticality allergies, or the allergies section is missing. */
data class AllergyAlert(val sectionMissing: Boolean, val highCriticality: List<Entry.Resolved>) {
    val isEmpty: Boolean get() = !sectionMissing && highCriticality.isEmpty()
}

data class Section(
    /** The registry entry, or null for a section with another code ("generic"). */
    val key: SectionKey?,
    val code: String,
    /** The document's own title for the section. */
    val documentTitle: String?,
    val state: SectionState,
    val entries: List<Entry>,
    /** The narrative as plain text (M-VIEW-6). */
    val narrative: String?,
)

/** One row of a section (M-VIEW-4). */
sealed interface Entry {
    data class Resolved(
        val resourceType: String,
        /** The concept in words, or null when the resource has none. */
        val text: String?,
        val details: List<Detail>,
        /** Set when the resource itself states an absence ("No known allergy"). */
        val absent: SectionState?,
        val inactiveOrRefuted: Boolean = false,
        /** Missing or wrong-type report and panel links in this row. */
        val unresolvedResults: Int = 0,
        val patientAsserted: Boolean = false,
    ) : Entry {
        /** An allergy without a name still raises the alert. */
        val alertName: String get() = text ?: resourceType

        /** Individual result parts with per-observation patient attribution (M-VIEW-4). */
        val resultValues: List<ResultValue>
            get() = details.firstOrNull { it.kind == DetailKind.VALUE }?.resultValues.orEmpty()
    }

    /** A reference that does not resolve in this Bundle (M-READ-1). */
    data object NotFound : Entry
}

enum class DetailKind {
    STATUS, CRITICALITY, REACTIONS, DOSAGE, DATE, ONSET, ABATEMENT, VALUE, INTERPRETATION,
    REFERENCE_RANGE, PERMIT, DENY, CONSENT,
}

/** One displayed result part (a report conclusion, direct observation or linked observation). */
data class ResultValue(val text: String, val patientAsserted: Boolean = false)

/**
 * A detail line. Calendar dates use the reader’s locale. Periods keep both
 * written bounds. STATUS and CRITICALITY values are FHIR codes, one per [codes] entry,
 * which the screen puts in words where it knows them (M-VIEW-7).
 */
data class Detail(
    val kind: DetailKind,
    val value: String,
    val codes: List<String> = listOf(value),
    /** Only a calendar date or the start of a period can order entries, never an age or free text. */
    val sortDate: String? = if (kind == DetailKind.DATE) value else null,
    val localizeDate: Boolean = kind == DetailKind.DATE,
    val resultValues: List<ResultValue> = emptyList(),
) {
    fun displayValue(locale: java.util.Locale): String =
        if (localizeDate) Format.date(value, locale) ?: value else value
}
