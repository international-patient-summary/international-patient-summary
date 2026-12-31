// A patient who has died, broken and mistyped safety entries, and a care plan.
package io.github.internationalpatientsummary.app.ips

object SafetyDocument {
    val json = """
        {"resourceType":"Bundle","type":"document","entry":[
        {"fullUrl":"urn:uuid:c0","resource":{"resourceType":"Composition",
         "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
         "section":[
          {"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
           "entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:gone"},{"reference":"urn:uuid:c"}]},
          {"code":{"coding":[{"system":"http://loinc.org","code":"18776-5"}]},"entry":[{"reference":"urn:uuid:plan"}]}]}},
        {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}],
         "deceasedDateTime":"2026-01-02"}},
        {"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance","code":{"text":"Penicillins"},
         "criticality":"high","reaction":[{"substance":{"text":"Amoxicillin"},"severity":"severe"}]}},
        {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Condition","code":{"text":"Asthma"}}},
        {"fullUrl":"urn:uuid:plan","resource":{"resourceType":"CarePlan","status":"active","title":"Plan",
         "activity":[{"detail":{"status":"not-started","doNotPerform":true,"code":{"text":"Running"}}},
         {"reference":{"reference":"urn:uuid:none"}},
         {"detail":{"code":{"text":"Walking"},"status":"scheduled"}}]}}
        ]}
    """.trimIndent()
}
