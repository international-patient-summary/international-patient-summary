// Resolve references within a Bundle (spec M-READ-1, FHIR R4 §2.36.4.1), honoring
// the referring entry's fullUrl base URL, exact fullUrl matches, and versionId.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import java.util.IdentityHashMap

class BundleIndex(bundle: JsonElement) {
    data class IndexedEntry(val resource: JsonObject, val fullUrl: String?)

    private val byFullUrl = HashMap<String, MutableList<IndexedEntry>>()
    private val byTypeId = HashMap<String, MutableList<IndexedEntry>>()

    private val containers = IdentityHashMap<JsonObject, JsonObject>()

    init {
        for (entry in bundle.list("entry")) {
            val resource = entry.obj("resource") ?: continue
            val fullUrl = entry.string("fullUrl")
            for (child in resource.list("contained").filterIsInstance<JsonObject>()) {
                containers[child] = resource
            }
            val record = IndexedEntry(resource, fullUrl)
            if (fullUrl != null) byFullUrl.getOrPut(fullUrl) { mutableListOf() }.add(record)
            val type = resource.string("resourceType")
            val id = resource.string("id")
            val resourceKey = if (type != null && id != null) "$type/$id" else null
            if (resourceKey != null) byTypeId.getOrPut(resourceKey) { mutableListOf() }.add(record)
            if (fullUrl != null) {
                val urlKey = typeIdOf(fullUrl)
                if (urlKey != null && urlKey != resourceKey) {
                    byTypeId.getOrPut(urlKey) { mutableListOf() }.add(record)
                }
            }
        }
    }

    /** The entry a reference names within this Bundle, honoring [fromFullUrl] and contained [fromResource]. */
    fun resolveEntry(
        reference: String?,
        fromFullUrl: String? = null,
        fromResource: JsonObject? = null,
    ): IndexedEntry? {
        val ref = reference?.trimReference()?.takeIf { it.isNotEmpty() } ?: return null
        if (ref.startsWith("#") && ref.length > 1) {
            val targetId = ref.substring(1)
            val hit = (containers[fromResource] ?: fromResource)?.list("contained")?.filterIsInstance<JsonObject>()
                ?.filter { it.string("id") == targetId }?.singleOrNull()
            return hit?.let { IndexedEntry(it, fromFullUrl) }
        }
        val versionId = versionIdOf(ref)
        val unversioned = if (versionId != null) ref.replace(HISTORY_SUFFIX, "") else ref
        // At each step: one candidate is the answer, several are no answer (never
        // the first), and none lets the next step try.
        val exact = matching(byFullUrl[ref], versionId)
        if (exact.isNotEmpty()) return exact.singleOrNull()
        if (versionId != null) {
            val history = matching(byFullUrl[unversioned], versionId)
            if (history.isNotEmpty()) return history.singleOrNull()
        }
        val key = typeIdOf(ref) ?: return null
        if (unversioned != key && unversioned != "/$key") return null
        val base = baseUrlOf(fromFullUrl)
        if (base != null) {
            val contextual = matching(byFullUrl["$base/$key"], versionId)
            if (contextual.isNotEmpty()) return contextual.singleOrNull()
        }
        return matching(byTypeId[key], versionId).singleOrNull()
    }

    private fun matching(candidates: List<IndexedEntry>?, versionId: String?): List<IndexedEntry> =
        candidates?.filter { matchesVersion(it.resource, versionId) }.orEmpty()

    /** The resource a reference names within this Bundle, or null. */
    fun resolve(reference: String?, fromFullUrl: String? = null, fromResource: JsonObject? = null): JsonObject? =
        resolveEntry(reference, fromFullUrl, fromResource)?.resource

    /** The resource a Reference element names. */
    fun resolve(reference: JsonElement?, fromFullUrl: String? = null, fromResource: JsonObject? = null): JsonObject? =
        resolve(reference.string("reference"), fromFullUrl, fromResource)

    companion object {
        private val TYPE_ID = Regex("""(?:^|/)([A-Z][A-Za-z]+)/([A-Za-z0-9\-.]{1,64})(?:/_history/([^/]+))?$""")
        private val HISTORY_SUFFIX = Regex("""/_history/[^/]+$""")

        /** "Type/id" from a reference or fullUrl, or null when it has none. */
        fun typeIdOf(reference: String): String? =
            TYPE_ID.find(reference)?.let { "${it.groupValues[1]}/${it.groupValues[2]}" }

        private fun versionIdOf(reference: String): String? =
            TYPE_ID.find(reference)?.groupValues?.getOrNull(3)?.takeIf { it.isNotEmpty() }

        private fun baseUrlOf(fullUrl: String?): String? {
            if (fullUrl == null || !fullUrl.startsWith("http://", ignoreCase = true) && !fullUrl.startsWith("https://", ignoreCase = true)) {
                return null
            }
            val key = typeIdOf(fullUrl) ?: return null
            val stripped = fullUrl.replace(HISTORY_SUFFIX, "")
            val suffix = "/$key"
            if (!stripped.endsWith(suffix)) return null
            return stripped.dropLast(suffix.length).takeIf { it.isNotEmpty() }
        }

        private fun matchesVersion(resource: JsonObject, versionId: String?): Boolean =
            versionId == null || resource.obj("meta").string("versionId") == versionId
    }
}
