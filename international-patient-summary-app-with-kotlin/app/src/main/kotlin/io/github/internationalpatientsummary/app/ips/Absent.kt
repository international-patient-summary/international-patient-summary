// Absent and unknown data (spec M-VIEW-5), the web viewer's src/lib/fhir/absent.ts:
//
//   emptyReason nilknown                      -> NONE_KNOWN
//   emptyReason notasked, notstarted          -> NOT_RECORDED
//   emptyReason unavailable, withheld, closed -> UNAVAILABLE (and any other code)
//   IPS absent/unknown "no-known-..."         -> NONE_KNOWN
//   IPS absent/unknown "no-...-info"          -> NOT_RECORDED
//   SNOMED CT "no known ..." concepts         -> NONE_KNOWN
//
// Words are never chosen here; the interface says each state from its strings.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** The state of a section, in the four words of M-VIEW-5 plus "known". */
enum class SectionState { KNOWN, NONE_KNOWN, NOT_RECORDED, UNAVAILABLE, MISSING }

object Absent {
    const val ABSENT_UNKNOWN_SYSTEM = "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips"
    const val SNOMED = "http://snomed.info/sct"

    /** SNOMED CT concepts that state an explicit negation ("none known"). */
    private val SNOMED_NONE_KNOWN = setOf(
        "716186003", // No known allergy
        "409137002", // No known history of drug allergy
        "428607008", // No known environmental allergy
        "429625007", // No known food allergy
        "428197003", // No known insect allergy
        "160245001", // No current problems or disability
    )

    private const val LIST_EMPTY_REASON = "http://terminology.hl7.org/CodeSystem/list-empty-reason"

    /**
     * The state an emptyReason names. Only a list-empty-reason code can say why a
     * list is empty; anything else reads as UNAVAILABLE.
     */
    fun stateFromEmptyReason(reason: JsonElement?): SectionState? {
        if (reason == null) return null
        val code = reason.list("coding")
            .filter { it.string("system") == LIST_EMPTY_REASON }
            .firstNotNullOfOrNull { it.string("code") }
        return when (code) {
            "nilknown" -> SectionState.NONE_KNOWN
            "notasked", "notstarted" -> SectionState.NOT_RECORDED
            else -> SectionState.UNAVAILABLE
        }
    }

    /** What an IPS absent/unknown or SNOMED CT negation code states, if anything. */
    fun kindOfConcept(concept: JsonElement?): SectionState? {
        for (coding in concept.list("coding")) {
            val system = coding.string("system")
            val code = coding.string("code") ?: continue
            if (system == ABSENT_UNKNOWN_SYSTEM) {
                if (code.startsWith("no-known-")) return SectionState.NONE_KNOWN
                if (code.endsWith("-info")) return SectionState.NOT_RECORDED
            }
            if (system == SNOMED && code in SNOMED_NONE_KNOWN) return SectionState.NONE_KNOWN
        }
        return null
    }

    private fun isInactiveOrRefuted(resource: JsonElement): Boolean {
        val type = resource.string("resourceType")
        if (type == "AllergyIntolerance" || type == "Condition") {
            val clinicalSystem = if (type == "AllergyIntolerance") Format.ALLERGY_CLINICAL_SYSTEM else Format.CONDITION_CLINICAL_SYSTEM
            val verificationSystem = if (type == "AllergyIntolerance") Format.ALLERGY_VERIFICATION_SYSTEM else Format.CONDITION_VERIFICATION_SYSTEM
            val verification = Format.fhirStatusCode(resource.field("verificationStatus"), verificationSystem)
            if (verification == "refuted" || verification == "entered-in-error") return true
            val clinical = Format.fhirStatusCode(resource.field("clinicalStatus"), clinicalSystem)
            if (clinical == "inactive" || clinical == "resolved") return true
        }
        return resource.text("status") == "entered-in-error"
    }

    /**
     * Whether a resource is an explicit statement of absence, such as an
     * AllergyIntolerance coded "no-known-allergies". Device use statements
     * carry the code on the referenced Device, so the index is passed in.
     */
    fun kindOfResource(resource: JsonElement, index: BundleIndex, fullUrl: String? = null): SectionState? {
        val owner = resource as? JsonObject
        if (isInactiveOrRefuted(resource)) return null
        return when (resource.string("resourceType")) {
            "DeviceUseStatement" -> {
                val device = index.resolve(resource.field("device"), fullUrl, owner)
                if (device?.string("resourceType") == "Device") kindOfConcept(device.field("type")) else null
            }
            "MedicationStatement", "MedicationRequest" -> {
                // The same concept supplies the name and any absence code.
                val direct = resource.field("medicationCodeableConcept")
                if (Format.displayOf(direct) != null) return kindOfConcept(direct)
                val medication = resource.field("medicationReference")?.let { index.resolve(it, fullUrl, owner) }
                if (medication?.string("resourceType") == "Medication") {
                    kindOfConcept(medication.field("code"))
                } else {
                    null
                }
            }
            "AllergyIntolerance", "Condition", "Procedure" -> kindOfConcept(resource.field("code"))
            "Immunization" -> kindOfConcept(resource.field("vaccineCode"))
            "Device" -> kindOfConcept(resource.field("type"))
            else -> null
        }
    }
}
