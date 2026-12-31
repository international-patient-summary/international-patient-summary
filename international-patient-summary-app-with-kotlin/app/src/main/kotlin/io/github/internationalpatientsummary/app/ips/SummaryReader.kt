// Read a checked Bundle into a Summary (spec §3.2, §4.2): resolve the subject,
// map sections through the registry, classify each section's state as the web
// viewer's src/lib/fhir/composition.ts does, and add missing required sections.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

object SummaryReader {
    /** How far a role's practitioner or organisation is followed, as in the iOS app. */
    private const val AUTHOR_DEPTH = 4

    /**
     * Parse, check and read a document.
     *
     * @throws RefusedException when it is refused (M-CHECK-1, M-CHECK-2).
     */
    fun open(bytes: ByteArray, id: Long): Summary = read(IpsCheck.parse(bytes), bytes, id)

    /** Preserve the original bytes of authenticated summaries imported under the earlier limits. */
    internal fun restore(id: Long, bytes: ByteArray): Summary = read(IpsCheck.parseSaved(bytes), bytes, id)

    /** Read a Bundle that has passed [IpsCheck.check]. */
    fun read(bundle: JsonObject, bytes: ByteArray, id: Long): Summary {
        val index = BundleIndex(bundle)
        val firstEntry = bundle.list("entry").first()
        val composition = firstEntry.obj("resource")!!
        val compositionFullUrl = firstEntry.string("fullUrl")
        val subject = index.resolve(composition.field("subject"), compositionFullUrl, composition)
            ?.takeIf { it.string("resourceType") == "Patient" }
        val sections = composition.list("section").filterIsInstance<JsonObject>()
            .map { readSection(it, composition, index, compositionFullUrl) }
        val present = sections.mapNotNull { it.key }.toSet()
        val missing = SectionKey.REQUIRED.filter { it !in present }.map {
            Section(it, it.loinc, null, SectionState.MISSING, emptyList(), null)
        }
        val allergies = sections.filter { it.key == SectionKey.ALLERGIES }
        val safety = sections.filter { it.key == SectionKey.ALLERGIES || it.key == SectionKey.ALERTS }
        return Summary(
            id = id,
            bytes = bytes,
            patient = subject?.let(::readPatient),
            document = DocumentInfo(
                title = composition.text("title"),
                date = composition.text("date"),
                authors = composition.list("author").mapNotNull { authorName(it, index, compositionFullUrl, composition) },
                status = composition.text("status"),
            ),
            sections = sections + missing,
            allergyAlert = AllergyAlert(
                sectionMissing = allergies.isEmpty(),
                highCriticality = allergies.flatMap { it.highCriticalityEntries },
                unresolved = safety.flatMap { section ->
                    section.entries.filter { it == Entry.NotFound }.map { section.key!! }
                },
                others = safety.flatMap { section ->
                    section.entries.filterIsInstance<Entry.Resolved>().filterNot { it.isAllergyOrAlert }
                },
            ),
        )
    }

    private val Section.highCriticalityEntries: List<Entry.Resolved>
        get() = entries.filterIsInstance<Entry.Resolved>().filter { entry ->
            entry.absent == null &&
                !entry.inactiveOrRefuted &&
                entry.details.any { it.kind == DetailKind.CRITICALITY && it.value == "high" }
        }

    private fun readPatient(patient: JsonObject) = PatientInfo(
        name = Format.humanName(patient.list("name")),
        birthDate = patient.text("birthDate"),
        gender = patient.text("gender"),
        identifiers = patient.list("identifier").mapNotNull { identifier ->
            val value = identifier.text("value") ?: return@mapNotNull null
            val system = identifier.text("system")
            IdentifierLabel(Format.systemLabel(system), value, Format.displayOf(identifier.field("type")), system)
        },
        deceased = patient.boolean("deceasedBoolean") == true || patient.text("deceasedDateTime") != null,
        deceasedDate = patient.text("deceasedDateTime"),
    )

    /** The name of whoever a reference names: a person, a role, an organisation, a device. */
    private fun authorName(
        reference: JsonElement,
        index: BundleIndex,
        fromFullUrl: String?,
        from: JsonObject? = null,
    ): String? {
        val hit = index.resolveEntry(reference.string("reference"), fromFullUrl, from)
            ?: return reference.text("display")
        return nameOf(hit.resource, index, hit.fullUrl, AUTHOR_DEPTH) ?: reference.text("display")
    }

    private fun nameOf(
        resource: JsonObject,
        index: BundleIndex,
        fromFullUrl: String?,
        remainingDepth: Int,
    ): String? {
        // Roles may name roles: a long or circular chain is not followed to its end.
        if (remainingDepth <= 0) return null
        return when (resource.string("resourceType")) {
            "Practitioner", "Patient", "RelatedPerson" -> Format.humanName(resource.list("name"))
            "Organization" -> resource.text("name")
            "Device" -> resource.list("deviceName").firstNotNullOfOrNull { it.text("name") }
            "PractitionerRole" -> listOf("practitioner", "organization").firstNotNullOfOrNull { field ->
                val hit = index.resolveEntry(resource.obj(field).string("reference"), fromFullUrl, resource)
                hit?.let { nameOf(it.resource, index, it.fullUrl, remainingDepth - 1) } ?: resource.obj(field).text("display")
            }
            else -> null
        }
    }

    private fun sectionCodeInfo(section: JsonElement): Pair<String, Boolean> {
        val codings = section.obj("code").list("coding")
        val loincCodes = codings.filter { it.string("system") == IpsCheck.LOINC_SYSTEM }.mapNotNull { it.string("code") }
        // The first LOINC code the registry knows names the section (M-READ-3); else the first.
        val loinc = loincCodes.firstOrNull { SectionKey.byCode(it) != null } ?: loincCodes.firstOrNull()
        if (loinc != null) return loinc to true
        val bare = codings.firstOrNull { it.string("system") == null && it.string("code") != null }?.string("code")
        if (bare != null) return bare to true
        val any = codings.firstNotNullOfOrNull { it.string("code") } ?: ""
        return any to false
    }

    private fun readSection(
        section: JsonObject,
        composition: JsonObject,
        index: BundleIndex,
        compositionFullUrl: String?,
    ): Section {
        val (code, isLoincOrBare) = sectionCodeInfo(section)
        val key = if (isLoincOrBare) SectionKey.byCode(code) else null
        val entries = mutableListOf<Entry>()
        var known = 0
        var unresolved = 0
        val absentKinds = mutableSetOf<SectionState>()
        for (reference in section.list("entry")) {
            // With the Composition, so that `#id` finds what it contains.
            val hit = index.resolveEntry(reference.string("reference"), compositionFullUrl, composition)
            if (hit == null) {
                unresolved++
                entries += Entry.NotFound
                continue
            }
            val absent = Absent.kindOfResource(hit.resource, index, hit.fullUrl)
            if (absent != null) absentKinds += absent else known++
            entries += EntryReader.read(hit.resource, index, absent, hit.fullUrl)
        }
        val narrative = Narrative.plainText(section.obj("text").string("div"))
        // A section the IG gives no entries (Patient story, or an unknown code)
        // carries its content in the narrative.
        val narrativeIsContent = key == null || key.resourceTypes.isEmpty()
        val state = when {
            known > 0 -> SectionState.KNOWN
            unresolved > 0 -> SectionState.UNAVAILABLE
            SectionState.NONE_KNOWN in absentKinds -> SectionState.NONE_KNOWN
            SectionState.NOT_RECORDED in absentKinds -> SectionState.NOT_RECORDED
            section.field("emptyReason") != null -> Absent.stateFromEmptyReason(section.field("emptyReason")) ?: SectionState.UNAVAILABLE
            narrative != null && narrativeIsContent -> SectionState.KNOWN
            else -> SectionState.NOT_RECORDED
        }
        return Section(key, code, section.text("title"), state, entries, narrative)
    }
}
