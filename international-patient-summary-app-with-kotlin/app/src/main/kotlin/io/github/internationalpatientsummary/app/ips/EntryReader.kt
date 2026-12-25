// One section entry as a row (spec M-VIEW-4): the concept in words, then the
// detail lines that are present. Values are shown as written.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

object EntryReader {
    fun read(resource: JsonObject, index: BundleIndex, absent: SectionState?, fullUrl: String? = null): Entry.Resolved {
        val type = resource.string("resourceType") ?: ""
        val (statusCodes, inactiveOrRefuted) = status(resource, type)
        val details = buildList {
            statusCodes.takeIf { it.isNotEmpty() }?.let { add(Detail(DetailKind.STATUS, it.joinToString(", "), it)) }
            if (type == "AllergyIntolerance") {
                resource.text("criticality")?.let { add(Detail(DetailKind.CRITICALITY, it)) }
                val reactions = resource.list("reaction").mapNotNull { reaction ->
                    val manifestations = reaction.list("manifestation").mapNotNull { Format.displayOf(it) }.distinct()
                    val text = manifestations.joinToString(", ").ifEmpty { null }
                    val severity = reaction.text("severity")?.let { "($it)" }
                    listOfNotNull(text, severity).joinToString(" ").ifEmpty { null }
                }
                if (reactions.isNotEmpty()) add(Detail(DetailKind.REACTIONS, reactions.distinct().joinToString("; ")))
            }
            dosage(resource, type)?.let { add(Detail(DetailKind.DOSAGE, it)) }
            date(resource)?.let { add(Detail(DetailKind.DATE, it)) }
            value(resource)?.let { add(Detail(DetailKind.VALUE, it)) }
            val interpretation = resource.list("interpretation").firstNotNullOfOrNull { Format.displayOf(it) }
            interpretation?.let { add(Detail(DetailKind.INTERPRETATION, it)) }
        }
        return Entry.Resolved(type, concept(resource, type, index, fullUrl), details, absent, inactiveOrRefuted)
    }

    /** The entry's concept in words (M-VIEW-4, M-VIEW-7). */
    fun concept(resource: JsonObject, type: String, index: BundleIndex, fullUrl: String? = null): String? = when (type) {
        "MedicationStatement", "MedicationRequest" ->
            Format.displayOf(resource.field("medicationCodeableConcept"))
                ?: index.resolve(resource.field("medicationReference"), fullUrl, resource)
                    ?.takeIf { it.string("resourceType") == "Medication" }
                    ?.let { Format.displayOf(it.field("code")) }
                ?: resource.obj("medicationReference").text("display")
        "Immunization" -> Format.displayOf(resource.field("vaccineCode"))
        "ImmunizationRecommendation" ->
            resource.list("recommendation").firstNotNullOfOrNull { rec ->
                rec.list("vaccineCode").firstNotNullOfOrNull { Format.displayOf(it) }
            }
        "DeviceUseStatement" ->
            index.resolve(resource.field("device"), fullUrl, resource)
                ?.takeIf { it.string("resourceType") == "Device" }
                ?.let { Format.displayOf(it.field("type")) }
                ?: resource.obj("device").text("display")
        "Device" -> Format.displayOf(resource.field("type"))
        // With no code, the substance a reaction names.
        "AllergyIntolerance" -> Format.displayOf(resource.field("code"))
            ?: resource.list("reaction").firstNotNullOfOrNull { Format.displayOf(it.field("substance")) }
        else -> Format.displayOf(resource.field("code"))
            ?: resource.list("category").firstNotNullOfOrNull { Format.displayOf(it) }
    }

    /** Clinical then verification status codes, else the resource's own status code. */
    private fun status(resource: JsonElement, type: String): Pair<List<String>, Boolean> {
        val (clinicalSystem, verificationSystem) = when (type) {
            "AllergyIntolerance" -> Format.ALLERGY_CLINICAL_SYSTEM to Format.ALLERGY_VERIFICATION_SYSTEM
            "Condition" -> Format.CONDITION_CLINICAL_SYSTEM to Format.CONDITION_VERIFICATION_SYSTEM
            else -> {
                val own = resource.text("status")
                return listOfNotNull(own) to (own == "entered-in-error")
            }
        }
        val clinicalCode = Format.fhirStatusCode(resource.field("clinicalStatus"), clinicalSystem)
        val verificationCode = Format.fhirStatusCode(resource.field("verificationStatus"), verificationSystem)
        val inactiveOrRefuted =
            verificationCode == "refuted" || verificationCode == "entered-in-error" ||
                clinicalCode == "inactive" || clinicalCode == "resolved" ||
                resource.text("status") == "entered-in-error"
        val shown = listOfNotNull(
            clinicalCode ?: Format.displayOf(resource.field("clinicalStatus")),
            verificationCode ?: Format.displayOf(resource.field("verificationStatus")),
        ).ifEmpty { listOfNotNull(resource.text("status")) }
        return shown to inactiveOrRefuted
    }

    private fun dosage(resource: JsonElement, type: String): String? {
        val field = when (type) {
            "MedicationStatement" -> "dosage"
            "MedicationRequest" -> "dosageInstruction"
            else -> return null
        }
        return resource.list(field).mapNotNull { it.text("text") }.joinToString("; ").ifEmpty { null }
    }

    private fun date(resource: JsonElement): String? =
        listOf("onsetDateTime", "effectiveDateTime", "occurrenceDateTime", "performedDateTime")
            .firstNotNullOfOrNull { resource.text(it) }
            ?: listOf("onsetPeriod", "effectivePeriod", "performedPeriod", "timingPeriod")
                .firstNotNullOfOrNull { resource.obj(it).text("start") }
            ?: listOf("onsetString", "occurrenceString", "performedString", "date", "recordedDate")
                .firstNotNullOfOrNull { resource.text(it) }

    private fun value(resource: JsonElement): String? {
        directValue(resource)?.let { return it }
        val components = resource.list("component").mapNotNull { component ->
            val measured = directValue(component) ?: return@mapNotNull null
            val label = Format.displayOf(component.field("code"))
            if (label != null) "$label: $measured" else measured
        }
        return components.joinToString("; ").ifEmpty { null }
    }

    private fun directValue(node: JsonElement): String? =
        Format.quantity(node.field("valueQuantity"))
            ?: node.text("valueString")
            ?: Format.displayOf(node.field("valueCodeableConcept"))
            ?: node.number("valueInteger")
            ?: node.boolean("valueBoolean")?.toString()
            ?: formatRange(node.field("valueRange"))
            ?: formatRatio(node.field("valueRatio"))
            ?: Format.displayOf(node.field("dataAbsentReason"))

    private fun formatRange(range: JsonElement?): String? {
        val obj = range as? JsonObject ?: return null
        val low = Format.quantity(obj.field("low"))
        val high = Format.quantity(obj.field("high"))
        return when {
            low != null && high != null -> "$low – $high"
            low != null -> "≥ $low"
            high != null -> "≤ $high"
            else -> null
        }
    }

    private fun formatRatio(ratio: JsonElement?): String? {
        val obj = ratio as? JsonObject ?: return null
        val num = Format.quantity(obj.field("numerator")) ?: return null
        val den = Format.quantity(obj.field("denominator")) ?: return null
        return "$num / $den"
    }
}
