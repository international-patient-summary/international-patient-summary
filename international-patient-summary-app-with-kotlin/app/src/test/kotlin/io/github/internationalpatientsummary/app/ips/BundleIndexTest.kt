// M-READ-1: by fullUrl, then by Type/id.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class BundleIndexTest {
    private val index = BundleIndex(
        Json.parseToJsonElement(
            """{"entry":[
              {"fullUrl":"urn:uuid:1","resource":{"resourceType":"Patient","id":"a"}},
              {"fullUrl":"https://example.org/fhir/Condition/c1","resource":{"resourceType":"Condition"}},
              {"resource":{"resourceType":"Device","id":"d1"}}
            ]}""",
        ),
    )

    @Test fun byFullUrl() {
        assertEquals("a", index.resolve("urn:uuid:1")?.string("id"))
        assertEquals("a", index.resolveEntry("urn:uuid:1")?.resource?.string("id"))
    }

    @Test fun byResourceTypeAndId() = assertEquals("a", index.resolve("Patient/a")?.string("id"))

    @Test fun byTheTypeAndIdAFullUrlEndsIn() =
        assertEquals("Condition", index.resolve("Condition/c1")?.string("resourceType"))

    @Test fun doesNotFallBackFromUnmatchedAbsoluteUrl() =
        assertNull(index.resolve("https://elsewhere.org/Device/d1/_history/2"))

    @Test fun resolvesRelativeReferenceAgainstReferringBaseAndVersion() {
        val multi = BundleIndex(
            Json.parseToJsonElement(
                """{"entry":[
                  {"fullUrl":"https://server-a.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","meta":{"versionId":"1"}}},
                  {"fullUrl":"https://server-b.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","meta":{"versionId":"2"}}}
                ]}""",
            ),
        )
        assertEquals(
            "2",
            multi.resolve("Patient/7", fromFullUrl = "https://server-b.example/fhir/Composition/1")
                ?.obj("meta")?.string("versionId"),
        )
        assertEquals(
            "2",
            multi.resolve("Patient/7/_history/2")?.obj("meta")?.string("versionId"),
        )
        assertNull(multi.resolve("Patient/7/_history/99"))
        assertNull(multi.resolve("https://server-c.example/fhir/Patient/7"))
    }

    @Test fun notFound() {
        assertNull(index.resolve("Patient/zzz"))
        assertNull(index.resolve(""))
        assertNull(index.resolve(null as String?))
    }
}
