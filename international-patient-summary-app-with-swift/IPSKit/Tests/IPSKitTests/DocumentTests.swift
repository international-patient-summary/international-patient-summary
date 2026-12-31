import Foundation
import Testing

@testable import IPSKit

/// The five IG examples (spec §7) and what the summary screen reads from them.
@Suite struct DocumentTests {
    static let fixtures = [
        "bundle-minimal", "bundle-ips-all-sections", "bundle-no-info-required-sections",
        "IPS-examples-Bundle-01", "IPS-examples-Bundle-with-immunization",
    ]

    static func open(_ name: String) throws -> Document {
        let url = try #require(
            Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
        return try Document.open(Data(contentsOf: url)).get()
    }

    @Test(arguments: fixtures) func everyExampleOpens(name: String) throws {
        let document = try Self.open(name)
        #expect(document.patient != nil, "\(name): the subject resolves to a Patient")
        #expect(document.patientName != nil)
        #expect(document.sections.contains { $0.key == .allergies })
        #expect(document.sections.allSatisfy { $0.entries.allSatisfy(\.resolved) }, "\(name)")
    }

    /// A medicine whose reference leads nowhere is not named by its resource type, and a
    /// vaccine forecast shows the date it was written, as on Android.
    @Test func unnamedEntriesAndWrittenDates() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},"section":[
             {"code":{"coding":[{"system":"http://loinc.org","code":"10160-0"}]},"entry":[{"reference":"urn:uuid:m"}]},
             {"code":{"coding":[{"system":"http://loinc.org","code":"11369-6"}]},"entry":[{"reference":"urn:uuid:v"}]}]}},
            {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}},
            {"fullUrl":"urn:uuid:m","resource":{"resourceType":"MedicationStatement","status":"active",
             "medicationReference":{"reference":"urn:uuid:none"}}},
            {"fullUrl":"urn:uuid:v","resource":{"resourceType":"ImmunizationRecommendation","date":"2026-03-04",
             "recommendation":[{"vaccineCode":[{"text":"Test vaccine"}]}]}}
            ]}
            """
        let entries = try Document.open(Data(json.utf8)).get().sections.flatMap(\.entries)
        let medicine = try #require(entries.first { $0.resourceType == "MedicationStatement" })
        #expect(!medicine.isNamed)
        let forecast = try #require(entries.first { $0.resourceType == "ImmunizationRecommendation" })
        #expect(forecast.isNamed && forecast.text == "Test vaccine")
        #expect(forecast.detail(.effective) == formatFHIRDate("2026-03-04"))
    }

    @Test func patientBanner() throws {
        let martha = try Self.open("IPS-examples-Bundle-01")
        #expect(martha.patientName == "Martha DeLarosa")
        #expect(martha.birthDate == "1972-05-01")
        #expect(martha.gender == "female")
        #expect(martha.highCriticalityAllergies == ["Substance with penicillin structure (substance)"])
        #expect(!martha.allergiesMissing)

        // Resolved by ResourceType/id, not fullUrl.
        let patricia = try Self.open("bundle-ips-all-sections")
        #expect(patricia.patientName == "Patricia JORDANA")
    }

    @Test func documentDetails() throws {
        let document = try Self.open("IPS-examples-Bundle-01")
        #expect(document.title == "Patient Summary as of December 11, 2017 14:30")
        #expect(document.date == "2017-12-11T14:30:00+01:00")
        #expect(!document.authors.isEmpty)
    }

    @Test func sectionsKeepCompositionOrder() throws {
        let document = try Self.open("IPS-examples-Bundle-01")
        #expect(
            document.sections.map(\.key) == [
                .problems, .medications, .allergies, .pastIllness, .planOfCare, .results,
            ])
        let all = try Self.open("bundle-ips-all-sections")
        #expect(all.sections.count == 16)
        #expect(all.sections.allSatisfy { $0.key != nil }, "every IPS 2.0.1 section is in the registry")
    }

    @Test func medicationsResolveTheirMedication() throws {
        let document = try Self.open("IPS-examples-Bundle-01")
        let medications = try #require(document.sections.first { $0.key == .medications })
        #expect(medications.entries.count == 2)
        #expect(medications.entries.allSatisfy { $0.text != "MedicationStatement" })
    }

    @Test func absentStatesFromEmptyReason() throws {
        let document = try Self.open("bundle-no-info-required-sections")
        for key in SectionKey.required {
            let section = try #require(document.sections.first { $0.key == key })
            #expect(section.state == .unavailable, "\(key)")
            #expect(section.emptyReason == "Unavailable")
        }
        #expect(document.sections.first { $0.key == .immunizations }?.state == .known)
    }

    @Test func aMixedAllergyListIsKnown() throws {
        // One real allergy and one "no known food allergy": the section is not "none known".
        let document = try Self.open("IPS-examples-Bundle-01")
        let allergies = try #require(document.sections.first { $0.key == .allergies })
        #expect(allergies.state == .known)
        #expect(allergies.entries.map(\.absent) == [nil, .noneKnown])
    }

    @Test func aMissingRequiredSectionIsListedLast() throws {
        var bundle = try JSONSerialization.jsonObject(with: try Self.data("bundle-minimal"))
            as! [String: Any]
        var entries = bundle["entry"] as! [[String: Any]]
        var composition = entries[0]["resource"] as! [String: Any]
        let sections = composition["section"] as! [[String: Any]]
        composition["section"] = sections.filter {
            (($0["code"] as! [String: Any])["coding"] as! [[String: Any]])[0]["code"] as! String
                != "48765-2"
        }
        entries[0]["resource"] = composition
        bundle["entry"] = entries
        let document = try Document.open(JSONSerialization.data(withJSONObject: bundle)).get()
        #expect(document.sections.last?.key == .allergies)
        #expect(document.sections.last?.state == .omitted)
        #expect(document.allergiesMissing)
        #expect(document.highCriticalityAllergies.isEmpty)
    }

    @Test func anUnresolvedReferenceIsKeptAndMarked() throws {
        var bundle = try JSONSerialization.jsonObject(with: try Self.data("bundle-minimal"))
            as! [String: Any]
        var entries = bundle["entry"] as! [[String: Any]]
        var composition = entries[0]["resource"] as! [String: Any]
        var sections = composition["section"] as! [[String: Any]]
        sections[0]["entry"] = [["reference": "urn:uuid:not-in-this-bundle"]]
        composition["section"] = sections
        entries[0]["resource"] = composition
        bundle["entry"] = entries
        let document = try Document.open(JSONSerialization.data(withJSONObject: bundle)).get()
        #expect(document.sections[0].entries.count == 1)
        #expect(document.sections[0].entries[0].resolved == false)
        #expect(document.sections[0].state == .unavailable)
    }

    /// The web viewer's state order, which the Android app ports too.
    @Test func sectionStatesFollowTheViewersOrder() {
        let known = Entry(resourceType: "Condition", text: "x", details: [], resolved: true, absent: nil, criticality: nil)
        let none = Entry(resourceType: "AllergyIntolerance", text: "x", details: [], resolved: true, absent: .noneKnown, criticality: nil)
        let nilKnown = FormatTests.json(
            #"{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"nilknown"}]}"#)
        #expect(state(of: [none, .unresolved], emptyReason: nil, hasNarrative: false, narrativeIsContent: false) == .unavailable)
        #expect(state(of: [known, .unresolved], emptyReason: nil, hasNarrative: false, narrativeIsContent: false) == .known)
        #expect(state(of: [.unresolved], emptyReason: nil, hasNarrative: true, narrativeIsContent: true) == .unavailable)
        #expect(state(of: [], emptyReason: nilKnown, hasNarrative: false, narrativeIsContent: false) == .noneKnown)
        #expect(state(of: [], emptyReason: nil, hasNarrative: true, narrativeIsContent: true) == .known)
        #expect(state(of: [], emptyReason: nil, hasNarrative: true, narrativeIsContent: false) == .notRecorded)
        #expect(state(of: [], emptyReason: nil, hasNarrative: false, narrativeIsContent: true) == .notRecorded)
    }

    @Test func aSubjectNotInTheBundleStillOpens() throws {
        let data = CheckTests.data(CheckTests.minimal())
        let document = try Document.open(data).get()
        #expect(document.patient == nil)
        #expect(document.sections.map(\.state) == [.omitted, .omitted, .omitted])
    }

    @Test func sharingGivesBackTheExactBytes() throws {
        let data = try Self.data("bundle-ips-all-sections")
        #expect(try Document.open(data).get().data == data)
    }

    @Test func observationsHaveAValue() throws {
        let document = try Self.open("bundle-ips-all-sections")
        let vitals = try #require(document.sections.first { $0.key == .vitalSigns })
        #expect(vitals.entries.contains { $0.detail(.value) != nil })
        #expect(vitals.entries.contains { ($0.detail(.value) ?? "").contains("140") && ($0.detail(.value) ?? "").contains("80") })
    }

    @Test func clinicalSafetyEdgeCases() throws {
        let json = """
        {
          "resourceType": "Bundle",
          "type": "document",
          "entry": [
            {
              "fullUrl": "urn:uuid:comp",
              "resource": {
                "resourceType": "Composition",
                "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
                "subject": { "reference": "urn:uuid:pat" },
                "section": [
                  {
                    "code": { "coding": [
                      { "system": "http://example.org/local", "code": "local-1" },
                      { "system": "http://loinc.org", "code": "48765-2" }
                    ] },
                    "entry": [{ "reference": "urn:uuid:refuted" }]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "10160-0" }] },
                    "entry": [{ "reference": "urn:uuid:ms" }]
                  }
                ]
              }
            },
            { "fullUrl": "urn:uuid:pat", "resource": { "resourceType": "Patient", "birthDate": "1950-01-01", "deceasedBoolean": true } },
            {
              "fullUrl": "urn:uuid:refuted",
              "resource": {
                "resourceType": "AllergyIntolerance",
                "criticality": "high",
                "verificationStatus": { "coding": [{ "code": "refuted" }] },
                "code": { "text": "Refuted Penicillin" }
              }
            },
            {
              "fullUrl": "urn:uuid:ms",
              "resource": {
                "resourceType": "MedicationStatement",
                "contained": [{ "resourceType": "Medication", "id": "m1", "code": { "text": "Contained Aspirin" } }],
                "medicationReference": { "reference": "#m1" }
              }
            }
          ]
        }
        """
        let document = try Document.open(Data(json.utf8)).get()
        #expect(document.isDeceased)
        #expect(!document.allergiesMissing)
        #expect(document.highCriticalityAllergies.isEmpty)
        let meds = try #require(document.sections.first { $0.key == .medications })
        #expect(meds.entries.first?.text == "Contained Aspirin")

        let deep = String(repeating: "[", count: 200) + String(repeating: "]", count: 200)
        #expect(throws: DecodingError.self) { _ = try JSON.parse(Data(deep.utf8)) }
    }

    @Test func referenceVersionsAuthorsValuesAndPdfLayoutEdgeCases() throws {
        let json = """
        {
          "resourceType": "Bundle",
          "type": "document",
          "entry": [
            {
              "fullUrl": "https://a.example/fhir/Composition/c1",
              "resource": {
                "resourceType": "Composition",
                "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
                "subject": { "reference": "Patient/7/_history/2" },
                "author": [
                  { "reference": "PractitionerRole/pr1" },
                  { "reference": "Organization/o1" },
                  { "reference": "Practitioner/missing" }
                ],
                "section": [
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "30954-2" }] },
                    "entry": [
                      { "reference": "urn:uuid:obs-ratio" },
                      { "reference": "urn:uuid:obs-bool" },
                      { "reference": "urn:uuid:ms-missing" }
                    ]
                  },
                  {
                    "title": "Story",
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "81338-6" }] },
                    "text": { "div": "<div>My story</div>" }
                  },
                  {
                    "title": "Custom A",
                    "code": { "coding": [{ "system": "http://example.org", "code": "x-1" }] },
                    "text": { "div": "<div>Note A</div>" }
                  },
                  {
                    "title": "Custom B",
                    "code": { "coding": [{ "system": "http://example.org", "code": "x-2" }] },
                    "text": { "div": "<div>Note B</div>" }
                  }
                ]
              }
            },
            {
              "fullUrl": "https://a.example/fhir/Patient/7",
              "resource": { "resourceType": "Patient", "meta": { "versionId": "2" }, "name": [{ "text": "Versioned Pat" }] }
            },
            {
              "fullUrl": "https://a.example/fhir/PractitionerRole/pr1",
              "resource": { "resourceType": "PractitionerRole", "practitioner": { "display": "Dr Fallback" } }
            },
            {
              "fullUrl": "https://a.example/fhir/Organization/o1",
              "resource": { "resourceType": "Organization", "name": "City Clinic" }
            },
            {
              "fullUrl": "urn:uuid:obs-ratio",
              "resource": {
                "resourceType": "Observation",
                "code": { "text": "Albumin/Creatinine" },
                "valueRatio": {
                  "numerator": { "value": 3, "unit": "mg" },
                  "denominator": { "value": 1, "unit": "mmol" }
                }
              }
            },
            {
              "fullUrl": "urn:uuid:obs-bool",
              "resource": {
                "resourceType": "Observation",
                "code": { "text": "Confirmed" },
                "valueBoolean": true
              }
            },
            {
              "fullUrl": "urn:uuid:ms-missing",
              "resource": {
                "resourceType": "MedicationStatement",
                "medicationReference": { "reference": "#not-there", "display": "Fallback Med" }
              }
            }
          ]
        }
        """
        let document = try Document.open(Data(json.utf8)).get()
        #expect(document.patientName == "Versioned Pat")
        #expect(document.resolve("Patient/7/_history/99") == nil)
        #expect(document.resolve("Patient/7/_history/") == nil)
        #expect(document.authors == ["Dr Fallback", "City Clinic"])
        let results = try #require(document.sections.first { $0.key == .results })
        #expect(results.entries.contains { $0.detail(.value) == "3\u{00A0}mg / 1\u{00A0}mmol" })
        #expect(results.entries.contains { $0.detail(.value) == "true" })
        #expect(results.entries.contains { $0.text == "Fallback Med" })
        let pdfSections = PDFLayout.sections(of: document)
        #expect(pdfSections.contains { $0.section.key == .patientStory })
        #expect(PDFLayout.plans(pdfSections).contains { $0.caps.values.contains(.omit) })
    }

    @Test func authorFallbacksObservationEdgeCasesAndNonPatientSubject() throws {
        let json = """
        {
          "resourceType": "Bundle",
          "type": "document",
          "entry": [
            {
              "fullUrl": "https://Patient/c1",
              "resource": {
                "resourceType": "Composition",
                "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
                "subject": { "reference": "Practitioner/not-a-patient" },
                "author": [
                  { "reference": "PractitionerRole/cycle" },
                  { "reference": "PractitionerRole/empty" },
                  { "reference": "Device/dev1" },
                  { "reference": "RelatedPerson/rp1" },
                  { "reference": "Location/loc1" },
                  { "reference": "Person/per1" }
                ],
                "section": [
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "48765-2" }] },
                    "entry": [
                      { "reference": "urn:uuid:al-sev" },
                      { "reference": "urn:uuid:al-unknown" }
                    ]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "10160-0" }] },
                    "entry": [{ "reference": "urn:uuid:med-nostatus" }]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "46264-8" }] },
                    "entry": [{ "reference": "urn:uuid:dev-entry" }]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "30954-2" }] },
                    "entry": [
                      { "reference": "urn:uuid:obs-comp" },
                      { "reference": "urn:uuid:obs-false" },
                      { "reference": "urn:uuid:obs-range" },
                      { "reference": "urn:uuid:untyped" }
                    ]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "11450-4" }] },
                    "entry": [{ "reference": "urn:uuid:cond-noinfo" }]
                  },
                  {
                    "code": { "coding": [{ "system": "http://loinc.org", "code": "47519-4" }] },
                    "entry": [{ "reference": "urn:uuid:proc-none" }]
                  },
                  {
                    "title": "Codeless Section"
                  }
                ]
              }
            },
            { "resource": [] },
            { "fullUrl": "Practitioner/not-a-patient", "resource": { "resourceType": "Practitioner", "name": [{ "text": "Dr P" }] } },
            { "fullUrl": "PractitionerRole/cycle", "resource": { "resourceType": "PractitionerRole", "practitioner": { "reference": "PractitionerRole/cycle" } } },
            { "fullUrl": "PractitionerRole/empty", "resource": { "resourceType": "PractitionerRole" } },
            { "fullUrl": "Device/dev1", "resource": { "resourceType": "Device", "deviceName": [{ "name": "IPS Emitter" }] } },
            { "fullUrl": "RelatedPerson/rp1", "resource": { "resourceType": "RelatedPerson", "name": [{ "given": ["Sam"], "family": "Helper" }] } },
            { "fullUrl": "Location/loc1", "resource": { "resourceType": "Location", "name": "Central Ward" } },
            { "fullUrl": "Person/per1", "resource": { "resourceType": "Person", "name": [{ "text": "Pat Person" }] } },
            { "fullUrl": "urn:uuid:al-sev", "resource": { "resourceType": "AllergyIntolerance", "code": { "text": "Pollen" }, "reaction": [{ "severity": "mild" }] } },
            { "fullUrl": "urn:uuid:al-unknown", "resource": { "resourceType": "AllergyIntolerance", "code": { "coding": [{ "system": "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips", "code": "no-allergy-info" }] } } },
            { "fullUrl": "urn:uuid:med-nostatus", "resource": { "resourceType": "MedicationStatement", "medicationCodeableConcept": { "text": "Vitamin D" } } },
            { "fullUrl": "urn:uuid:dev-entry", "resource": { "resourceType": "Device", "type": { "text": "Stent" } } },
            { "fullUrl": "urn:uuid:obs-comp", "resource": { "resourceType": "Observation", "code": { "text": "Panel" }, "component": [{ "valueQuantity": { "value": 9, "unit": "mg" } }, { "code": { "text": "Empty" } }] } },
            { "fullUrl": "urn:uuid:obs-false", "resource": { "resourceType": "Observation", "code": { "text": "Flagged" }, "valueBoolean": false } },
            { "fullUrl": "urn:uuid:obs-range", "resource": { "resourceType": "Observation", "code": { "text": "Span" }, "valueRange": { "low": { "value": 1, "unit": "mg" }, "high": { "value": 5, "unit": "mg" } } } },
            { "fullUrl": "urn:uuid:untyped", "resource": {} },
            { "fullUrl": "urn:uuid:cond-noinfo", "resource": { "resourceType": "Condition", "code": { "coding": [{ "system": "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips", "code": "no-problem-info" }] } } },
            { "fullUrl": "urn:uuid:proc-none", "resource": { "resourceType": "Procedure", "code": { "coding": [{ "system": "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips", "code": "no-known-procedures" }] } } }
          ]
        }
        """
        let document = try Document.open(Data(json.utf8)).get()
        #expect(document.patient == nil)
        #expect(document.resolve("patient/1") == nil)
        #expect(document.authors == ["IPS Emitter", "Sam Helper", "Central Ward", "Pat Person"])
        let devices = try #require(document.sections.first { $0.key == .devices })
        #expect(devices.entries.first?.text == "Stent")
        let results = try #require(document.sections.first { $0.key == .results })
        #expect(results.entries.contains {
            $0.detail(.value).map(AppWords.english) == "9\u{00A0}mg; Empty: No readable value"
        })
        #expect(results.entries.contains { $0.detail(.value) == "false" })
        #expect(results.entries.contains { $0.detail(.value) == "1\u{00A0}mg–5\u{00A0}mg" })
        #expect(results.entries.contains { $0.text == "?" })
        let problems = try #require(document.sections.first { $0.key == .problems })
        #expect(problems.state == .notRecorded)
        let procedures = try #require(document.sections.first { $0.key == .procedures })
        #expect(procedures.state == .noneKnown)
        _ = PDFLayout.sections(of: document)

        // deceasedDateTime also marks the patient as deceased, and bare Composition/Patient defaults stay empty.
        let deceasedDateJson = """
        {"resourceType":"Bundle","type":"document","entry":[
          {"resource":{"resourceType":"Composition","type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"Patient/d"}}},
          {"resource":{"resourceType":"Patient","id":"d","deceasedDateTime":"2024-01-01"}}
        ]}
        """
        let deceasedDoc = try Document.open(Data(deceasedDateJson.utf8)).get()
        #expect(deceasedDoc.isDeceased)
        #expect(deceasedDoc.authors.isEmpty)
        #expect(deceasedDoc.identifiers.isEmpty)

        // Composition without type coding is refused as notAPatientSummary.
        let noType = #"{"resourceType":"Bundle","type":"document","entry":[{"resource":{"resourceType":"Composition","subject":{"reference":"Patient/1"}}}]}"#
        #expect(check(Data(noType.utf8)) == .failure(.notAPatientSummary))
    }

    @Test func bannerScreenAndPDFKeepSourceDatesAndClinicalDecimals() throws {
        var source = try #require(String(data: Self.data("bundle-ips-all-sections"), encoding: .utf8))
        source = source.replacingOccurrences(of: #""birthDate" : "1956-09-30""#, with: #""birthDate" : "2023-02-31""#)
        source = source.replacingOccurrences(of: #""value" : 4.1"#, with: #""value" : 0.12345678901234567890"#, options: [], range: source.range(of: #""value" : 4.1"#))
        let document = try Document.open(try #require(source.data(using: .utf8))).get()

        #expect(document.birthDate == "2023-02-31")
        #expect(formatFHIRDate(document.birthDate, locale: Locale(identifier: "en_GB")) == "2023-02-31")
        #expect(ageText(birthDate: document.birthDate) == nil)
        let entry = try #require(document.sections.flatMap(\.entries).first { $0.detail(.value) == "0.12345678901234567890\u{00A0}mmol/L" })
        let pdfEntries = PDFLayout.sections(of: document).flatMap { $0.mustShow + $0.others }
        #expect(pdfEntries.contains { $0.detail(.value) == entry.detail(.value) })
    }

    static func data(_ name: String) throws -> Data {
        let url = try #require(
            Bundle.module.url(forResource: name, withExtension: "json", subdirectory: "Fixtures"))
        return try Data(contentsOf: url)
    }
}
