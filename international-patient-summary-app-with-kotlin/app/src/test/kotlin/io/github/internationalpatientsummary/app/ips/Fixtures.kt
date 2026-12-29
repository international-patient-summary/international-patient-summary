package io.github.internationalpatientsummary.app.ips

object Fixtures {
    val NAMES = listOf(
        "bundle-minimal",
        "bundle-ips-all-sections",
        "bundle-no-info-required-sections",
        "IPS-examples-Bundle-01",
        "IPS-examples-Bundle-with-immunization",
    )

    fun bytes(name: String): ByteArray =
        requireNotNull(Fixtures::class.java.getResourceAsStream("/fixtures/$name.json")) { name }.use { it.readBytes() }

    fun open(name: String): Summary = SummaryReader.open(bytes(name), 1)

    fun directive() = bundle(
        """{"code":{"coding":[{"code":"42348-3"}]},"entry":[{"reference":"Consent/c"}]}""",
        """{"resource":{"resourceType":"Consent","id":"c","status":"active","scope":{"text":"Records"},
           "provision":{"type":"deny","code":[{"text":"Disclosure"}]}}}""",
    )

    fun conditionAges() = bundle(
        """{"code":{"coding":[{"code":"11450-4"}]},"entry":[{"reference":"Condition/c"}]}""",
        """{"resource":{"resourceType":"Condition","id":"c","code":{"text":"Example condition"},
           "onsetAge":{"value":2.00,"unit":"years"},"abatementRange":{"low":{"value":5.50,"unit":"years"}}}}""",
    )

    fun incompletePanel() = bundle(
        """{"code":{"coding":[{"system":"http://loinc.org","code":"30954-2"}]},"entry":[{"reference":"Observation/o"}]}""",
        """
        {"resource":{"resourceType":"Observation","id":"o","code":{"text":"Sample"},"effectivePeriod":{"end":"2025-12"},
         "valueTime":"08:09:10.0400","component":[{"code":{"text":"Date"},"valueDateTime":"2027-03-07"},
         {"code":{"text":"Window"},"valuePeriod":{"start":"2026-02","end":"2026-03"}}],
         "hasMember":[{"reference":"Observation/gone"},{"reference":"Patient/p1"}]}}
        """,
    )

    /** A Bundle around a Composition and other entries, for crafted cases. */
    fun bundle(sections: String, vararg entries: String, subject: String = "Patient/p1"): ByteArray = """
        {"resourceType":"Bundle","type":"document","entry":[
          {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition","title":"Crafted",
            "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
            "subject":{"reference":"$subject"},"section":[$sections]}},
          {"fullUrl":"https://example.org/fhir/Patient/p1","resource":{"resourceType":"Patient","id":"p1",
            "name":[{"family":"Example","given":["Pat"]}]}}
          ${entries.joinToString("") { ",$it" }}
        ]}
    """.trimIndent().toByteArray()
}
