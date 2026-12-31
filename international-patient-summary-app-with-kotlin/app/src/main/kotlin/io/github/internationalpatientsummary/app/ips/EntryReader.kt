// One section entry as a row (spec M-VIEW-4): the concept in words, then the
// detail lines that are present. Values are shown as written.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.util.Collections
import java.util.IdentityHashMap

object EntryReader {
    fun read(resource: JsonObject, index: BundleIndex, absent: SectionState?, fullUrl: String? = null): Entry.Resolved {
        val type = resource.string("resourceType") ?: ""
        val (statusCodes, inactiveOrRefuted) = status(resource, type)
        val results = readResults(resource, index, fullUrl)
        val details = buildList {
            if (resource.boolean("doNotPerform") == true) {
                val medicine = type == "MedicationRequest" || type == "MedicationStatement"
                add(Detail(if (medicine) DetailKind.NOT_TO_BE_GIVEN else DetailKind.NOT_TO_BE_DONE, ""))
            }
            statusCodes.takeIf { it.isNotEmpty() }?.let { add(Detail(DetailKind.STATUS, it.joinToString(", "), it)) }
            if (type == "AllergyIntolerance") {
                resource.text("criticality")?.let { add(Detail(DetailKind.CRITICALITY, it)) }
                resource.text("type")?.let { add(Detail(DetailKind.TYPE, it)) }
                val reactions = resource.list("reaction").mapNotNull { reaction ->
                    val manifestations = reaction.list("manifestation").mapNotNull { Format.displayOf(it) }.distinct()
                    val text = manifestations.joinToString(", ").ifEmpty { null }
                    val severity = reaction.text("severity")?.let { "($it)" }
                    listOfNotNull(text, severity).joinToString(" ").ifEmpty { null }
                }
                if (reactions.isNotEmpty()) add(Detail(DetailKind.REACTIONS, reactions.distinct().joinToString("; ")))
            }
            addAll(dosages(resource, type))
            (timing(resource, "onset", DetailKind.ONSET) ?: date(resource))?.let { add(it) }
            if (type == "Condition") timing(resource, "abatement", DetailKind.ABATEMENT)?.let { add(it) }
            results.text?.let { add(Detail(DetailKind.VALUE, it, resultValues = results.values)) }
            interpretations(resource)?.let { add(Detail(DetailKind.INTERPRETATION, it)) }
            for (range in resource.list("referenceRange")) {
                val value = range.text("text") ?: formatRange(range) ?: continue
                add(Detail(DetailKind.REFERENCE_RANGE, value))
            }
            if (type == "Consent") addAll(provisions(resource.obj("provision")))
            resource.list("protocolApplied").firstOrNull().number("doseNumberPositiveInt")
                ?.let { add(Detail(DetailKind.DOSE, it)) }
            resource.text("lotNumber")?.let { add(Detail(DetailKind.LOT, it)) }
        }
        return Entry.Resolved(
            type, concept(resource, type, index, fullUrl), details, absent, inactiveOrRefuted,
            unresolvedResults = results.unresolved,
            patientAsserted = isPatientAsserted(resource),
        )
    }

    private fun isPatientAsserted(resource: JsonObject): Boolean =
        resource.obj("meta").list("security").any {
            it.string("system") == "http://terminology.hl7.org/CodeSystem/v3-ObservationValue" &&
                it.string("code") == "PATAST"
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
        "Consent" -> resource.list("category").firstNotNullOfOrNull { Format.displayOf(it) }
            ?: Format.displayOf(resource.field("scope"))
        "ImmunizationRecommendation" -> resource.list("recommendation").mapNotNull { rec ->
            val names = rec.list("vaccineCode").mapNotNull { Format.displayOf(it) }.joinToString(", ")
                .ifEmpty { Format.displayOf(rec.field("targetDisease")) }
            listOfNotNull(names, Format.displayOf(rec.field("forecastStatus"))).joinToString(" — ").ifEmpty { null }
        }.joinToString("; ").ifEmpty { null }
        "DeviceUseStatement" ->
            index.resolve(resource.field("device"), fullUrl, resource)
                ?.takeIf { it.string("resourceType") == "Device" }
                ?.let { Format.displayOf(it.field("type")) }
                ?: resource.obj("device").text("display")
        "CarePlan" -> resource.text("title") ?: resource.text("description")
            ?: resource.list("category").firstNotNullOfOrNull { Format.displayOf(it) }
        "Device" -> Format.displayOf(resource.field("type"))
        // With no code, the substance a reaction names.
        "AllergyIntolerance" -> Format.displayOf(resource.field("code"))
            ?: resource.list("reaction").firstNotNullOfOrNull { Format.displayOf(it.field("substance")) }
        else -> Format.displayOf(resource.field("code"))
            ?: resource.text("title")
            ?: resource.text("description")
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

    /** Each dosage on its own line, so parts of two are never mixed (M-VIEW-4). */
    private fun dosages(resource: JsonElement, type: String): List<Detail> {
        val field = when (type) {
            "MedicationStatement" -> "dosage"
            "MedicationRequest" -> "dosageInstruction"
            else -> return emptyList()
        }
        return resource.list(field).flatMap { dosage ->
            val (words, complete) = wordsOfDosage(dosage)
            listOfNotNull(
                words?.let { Detail(DetailKind.DOSAGE, it) },
                if (complete) null else Detail(DetailKind.DOSAGE_INCOMPLETE, ""),
            )
        }
    }

    /**
     * The author's `text` and then any different `patientInstruction`; else the parts that need no
     * words of the app's own, false when something is left out.
     */
    private fun wordsOfDosage(dosage: JsonElement): Pair<String?, Boolean> {
        val instruction = dosage.text("patientInstruction")
        // The instruction for the patient follows the text when it says something else.
        dosage.text("text")?.let { text -> return listOfNotNull(text, instruction?.takeIf { it != text }).joinToString(", ") to true }
        var complete = dosage.hasOnly(DOSAGE_WORDED) && dosage.boolean("asNeededBoolean") != true
        val parts = mutableListOf<String>()
        fun add(node: JsonElement?, words: String?) {
            if (node == null) return
            if (words != null) parts.add(words) else complete = false
        }
        // One of these that is not a list cannot be shown.
        if (listOf("doseAndRate", "additionalInstruction").any { dosage.field(it) != null && dosage.field(it) !is JsonArray }) {
            complete = false
        }
        val amounts = dosage.list("doseAndRate")
        amounts.firstOrNull()?.let { amount ->
            if (amounts.size > 1 || !amount.hasOnly(setOf("type", "doseQuantity", "doseRange"))) complete = false
            add(amount.field("doseQuantity"), Format.quantity(amount.field("doseQuantity")))
            add(amount.field("doseRange"), formatRange(amount.field("doseRange")))
        }
        add(dosage.field("route"), Format.displayOf(dosage.field("route")))
        dosage.field("timing")?.let { timing ->
            if (!timing.hasOnly(setOf("id", "code"))) complete = false
            add(timing.field("code"), Format.displayOf(timing.field("code")))
        }
        for (key in listOf("site", "method")) add(dosage.field(key), Format.displayOf(dosage.field(key)))
        for (further in dosage.list("additionalInstruction")) add(further, Format.displayOf(further))
        add(dosage.field("patientInstruction"), instruction)
        return parts.takeIf { it.isNotEmpty() }?.joinToString(", ") to complete
    }

    private fun JsonElement.hasOnly(keys: Set<String>): Boolean = (this as? JsonObject)?.keys?.all { it in keys } == true

    private val DOSAGE_WORDED = setOf(
        "id", "sequence", "doseAndRate", "route", "site", "method", "timing", "additionalInstruction",
        "patientInstruction", "asNeededBoolean",
    )

    /** Number nested exceptions in source order. Never inherit a parent's decision. */
    private fun provisions(root: JsonObject?): List<Detail> = buildList {
        if (root == null) return@buildList
        val pending = ArrayDeque<Pair<JsonElement, String>>()
        pending.addLast(root to if (root.list("provision").isEmpty()) "" else "1")
        while (pending.isNotEmpty()) {
            val (node, path) = pending.removeLast()
            val decision = node.text("type")
            val kind = when (decision) {
                "permit" -> DetailKind.PERMIT
                "deny" -> DetailKind.DENY
                else -> DetailKind.CONSENT
            }
            val scope = mutableListOf<String>()
            if (kind == DetailKind.CONSENT && decision != null) scope.add(decision)
            (node.list("action") + node.list("code")).mapNotNullTo(scope) { Format.displayOf(it) }
            periodText(node.obj("period"))?.let { scope.add(it) }
            if (decision != null || scope.isNotEmpty()) add(Detail(kind, "$path ${scope.joinToString(", ")}".trim()))
            val children = node.list("provision")
            for (i in children.indices.reversed()) pending.addLast(children[i] to "$path.${i + 1}")
        }
    }

    private fun interpretations(node: JsonElement): String? =
        node.list("interpretation").mapNotNull { Format.displayOf(it) }.joinToString("; ").ifEmpty { null }

    private fun timing(resource: JsonObject, key: String, kind: DetailKind): Detail? {
        resource.text(key + "DateTime")?.let {
            return Detail(kind, it, sortDate = it.takeIf { kind == DetailKind.ONSET }, localizeDate = 'T' !in it)
        }
        val period = resource.obj(key + "Period")
        periodText(period)?.let {
            return Detail(kind, it, sortDate = period.text("start").takeIf { kind == DetailKind.ONSET })
        }
        val words = Format.quantity(resource.field(key + "Age"))
            ?: formatRange(resource.field(key + "Range"))
            ?: resource.text(key + "String")
            ?: return null
        return Detail(kind, words)
    }

    private fun date(resource: JsonObject): Detail? {
        for (key in listOf("effective", "occurrence", "performed", "timing")) {
            resource.text(key + "DateTime")?.let { return Detail(DetailKind.DATE, it) }
            val period = resource.obj(key + "Period")
            periodText(period)?.let {
                return Detail(DetailKind.DATE, it, sortDate = period.text("start"), localizeDate = false)
            }
            if (key == "effective") resource.text("effectiveInstant")?.let { return Detail(DetailKind.DATE, it) }
        }
        (resource.text("occurrenceString") ?: resource.text("performedString"))?.let {
            return Detail(DetailKind.DATE, it, sortDate = null, localizeDate = false)
        }
        return (resource.text("date") ?: resource.text("recordedDate") ?: resource.text("issued"))
            ?.let { Detail(DetailKind.DATE, it) }
    }

    private data class Results(val text: String?, val values: List<ResultValue>, val unresolved: Int)

    /** Expand observations in reference order. Aliases resolve to the same JSON object. */
    private fun readResults(root: JsonObject, index: BundleIndex, fullUrl: String?): Results {
        var unresolved = 0
        val pending = ArrayDeque<BundleIndex.IndexedEntry>()
        pending.addLast(BundleIndex.IndexedEntry(root, fullUrl))
        val visited = Collections.newSetFromMap(IdentityHashMap<JsonObject, Boolean>())
        val parts = mutableListOf<ResultValue>()
        if (root.string("resourceType") == "DiagnosticReport") {
            val conclusion = root.text("conclusion")
                ?: root.list("conclusionCode").firstNotNullOfOrNull { Format.displayOf(it) }
            if (conclusion != null) parts.add(ResultValue(conclusion, patientAsserted = false))
        }
        while (pending.isNotEmpty()) {
            val (node, url) = pending.removeLast()
            if (!visited.add(node)) continue
            val linked = node !== root
            val measures = mutableListOf<Measure>()
            val own = listOfNotNull(directValue(node), if (linked) interpretations(node) else null)
            // A linked result carries its own ranges; the row's own are a detail of their own.
            val ownRanges = if (linked) ranges(node) else emptyList()
            if (own.isNotEmpty() || ownRanges.isNotEmpty()) measures.add(Measure(own.joinToString(" "), ownRanges))
            var hasComponent = false
            for (component in node.list("component")) {
                val measured = listOfNotNull(directValue(component), interpretations(component)).joinToString(" ")
                if (measured.isEmpty()) continue
                hasComponent = true
                val label = Format.displayOf(component.field("code"))
                measures.add(Measure(if (label != null) "$label: $measured" else measured, ranges(component)))
            }
            val status = if (linked) node.text("status")?.takeUnless { it == "final" } else null
            // A named result without a value is still named (M-VIEW-4).
            val hasNoValue = linked && own.isEmpty() && !hasComponent && node.list("hasMember").isEmpty()
            if (measures.isNotEmpty() || status != null || hasNoValue) {
                val name = if (linked) Format.displayOf(node.field("code")) ?: "Observation".takeIf { hasNoValue } else null
                parts.add(ResultValue(name, measures, status, hasNoValue, linked && isPatientAsserted(node)))
            }
            val field = when (node.string("resourceType")) {
                "Observation" -> "hasMember"
                "DiagnosticReport" -> "result"
                else -> continue
            }
            for (ref in node.list(field).asReversed()) {
                val hit = index.resolveEntry(ref.string("reference"), url, node)
                if (hit != null && hit.resource.string("resourceType") == "Observation") {
                    pending.addLast(hit)
                } else {
                    unresolved++
                }
            }
        }
        return Results(parts.joinToString("; ") { it.text }.ifEmpty { null }, parts, unresolved)
    }

    private fun ranges(node: JsonElement): List<String> =
        node.list("referenceRange").mapNotNull { it.text("text") ?: formatRange(it) }

    private fun directValue(node: JsonElement): String? =
        Format.quantity(node.field("valueQuantity"))
            ?: node.text("valueString")
            ?: Format.displayOf(node.field("valueCodeableConcept"))
            ?: node.number("valueInteger")
            ?: node.boolean("valueBoolean")?.toString()
            ?: formatRange(node.field("valueRange"))
            ?: formatRatio(node.field("valueRatio"))
            ?: node.text("valueDateTime")
            ?: node.text("valueTime")
            ?: periodText(node.obj("valuePeriod"))
            ?: Format.displayOf(node.field("dataAbsentReason"))

    private fun periodText(period: JsonObject?): String? {
        val start = period.text("start")
        val end = period.text("end")
        if (start == null && end == null) return null
        return "${start ?: "…"} – ${end ?: "…"}"
    }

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
