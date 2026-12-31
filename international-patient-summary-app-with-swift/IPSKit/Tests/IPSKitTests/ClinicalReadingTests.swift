import Foundation
import Testing

@testable import IPSKit

/// Reading rules that must not drop or mislead (M-VIEW-2, M-VIEW-4, M-PDF-1, M-READ-3).
@Suite struct ClinicalReadingTests {
    /// A document with one section per (LOINC code, narrative, resources).
    static func document(_ code: String, narrative: String? = nil, listed: Int? = nil, _ resources: [String])
        throws -> Document
    {
        let refs = (0..<(listed ?? resources.count)).map { "{\"reference\":\"urn:uuid:r\($0)\"}" }
        let text = narrative.map { ",\"text\":{\"div\":\"<div>\($0)</div>\"}" } ?? ""
        let entries = resources.enumerated().map { ",{\"fullUrl\":\"urn:uuid:r\($0.offset)\",\"resource\":\($0.element)}" }
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
             "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"\(code)"}]},
             "entry":[\(refs.joined(separator: ","))]\(text)}]}},
            {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}}
            \(entries.joined())
            ]}
            """
        return try Document.open(Data(json.utf8)).get()
    }

    static func entries(_ code: String, _ resources: [String]) throws -> [Entry] {
        try #require(document(code, resources).sections.first).entries
    }

    static func kinds(_ entry: Entry) -> [String] { entry.details.map(\.kind.rawValue) }

    static func dosages(_ entry: Entry) -> [String] {
        entry.details.filter { $0.kind.rawValue.hasPrefix("dosage") }.map { "\($0.kind.rawValue) \($0.value)" }
    }

    @Test func aProhibitionIsSaidOnAnyResource() throws {
        let entries = try Self.entries("18776-5", [
            #"{"resourceType":"MedicationRequest","status":"active","doNotPerform":true,"medicationCodeableConcept":{"text":"Aspirin"}}"#,
            #"{"resourceType":"ServiceRequest","status":"active","doNotPerform":true,"code":{"text":"Blood transfusion"}}"#,
            #"{"resourceType":"ServiceRequest","status":"active","doNotPerform":false,"code":{"text":"Physiotherapy"}}"#,
        ])
        #expect(Self.kinds(entries[0]).first == "notToBeGiven")
        #expect(Self.kinds(entries[1]).first == "notToBeDone")
        #expect(!Self.kinds(entries[2]).contains { $0.hasPrefix("notToBe") })
    }

    /// RR-6: one line for each dosage, never parts of two on one line.
    @Test func eachDosageIsWordedOnItsOwn() throws {
        let entries = try Self.entries("10160-0", [
            #"{"resourceType":"MedicationStatement","status":"active","medicationCodeableConcept":{"text":"Drug a"},"dosage":[{"doseAndRate":[{"doseQuantity":{"value":10.50,"unit":"mg"}}],"route":{"text":"oral"},"timing":{"code":{"text":"Every morning"}}},{"text":"Inject 4 units under the skin at bedtime"}]}"#,
            #"{"resourceType":"MedicationRequest","status":"active","medicationCodeableConcept":{"text":"Drug b"},"dosageInstruction":[{"doseAndRate":[{"doseQuantity":{"value":5,"unit":"mg"}}],"timing":{"repeat":{"frequency":1,"period":1,"periodUnit":"wk"}}},{"timing":{"repeat":{"timeOfDay":["08:00:00"]}}},{"text":"Then stop"}]}"#,
        ])
        #expect(Self.dosages(entries[0]) == [
            "dosage 10.50\u{a0}mg, oral, Every morning", "dosage Inject 4 units under the skin at bedtime",
        ])
        #expect(Self.dosages(entries[1]) == [
            "dosage 5\u{a0}mg", "dosageIncomplete ", "dosageIncomplete ", "dosage Then stop",
        ])
    }

    @Test func aLinkedResultWithNoValueIsStillNamed() throws {
        let entries = try Self.entries("30954-2", [
            #"{"resourceType":"DiagnosticReport","status":"final","result":[{"reference":"urn:uuid:r1"},{"reference":"urn:uuid:r2"},{"reference":"urn:uuid:r3"}]}"#,
            #"{"resourceType":"Observation","status":"final","code":{"text":"Hb"},"valueQuantity":{"value":13.20,"unit":"g/dL"}}"#,
            #"{"resourceType":"Observation","status":"final","code":{"text":"Culture"}}"#,
            #"{"resourceType":"Observation","status":"preliminary","code":{"text":"Smear"}}"#,
        ])
        #expect(entries[0].detail(.value) == "Hb: 13.20\u{a0}g/dL; Culture; Smear: preliminary")
    }

    @Test func linkedResultsAndComponentsKeepTheirRanges() throws {
        let entries = try Self.entries("30954-2", [
            #"{"resourceType":"DiagnosticReport","status":"final","result":[{"reference":"urn:uuid:r1"},{"reference":"urn:uuid:r2"}]}"#,
            #"{"resourceType":"Observation","status":"final","code":{"text":"Potassium"},"valueQuantity":{"value":6.50,"unit":"mmol/L"},"referenceRange":[{"low":{"value":3.5,"unit":"mmol/L"},"high":{"value":5.1,"unit":"mmol/L"}}]}"#,
            #"{"resourceType":"Observation","status":"final","code":{"text":"Pressure"},"component":[{"code":{"text":"Systolic"},"valueQuantity":{"value":150,"unit":"mmHg"},"referenceRange":[{"text":"90 to 120"}]}]}"#,
        ])
        #expect(entries[0].detail(.value)
            == "Potassium: 6.50\u{a0}mmol/L (3.5\u{a0}mmol/L–5.1\u{a0}mmol/L); Pressure: Systolic: 150\u{a0}mmHg (90 to 120)")
    }

    @Test func theFirstRegistryCodeNamesTheSection() throws {
        let json = #"{"code":{"coding":[{"system":"http://loinc.org","code":"99999-9"},{"system":"http://loinc.org","code":"48765-2"}]}}"#
        let section = try JSON.parse(Data(json.utf8))
        #expect(Document.sectionCode(of: section).code == "48765-2")
    }

    @Test func instantsAndIssuedDatesOrderResultsAndInvalidDatesDoNot() throws {
        let entries = try Self.entries("30954-2", [
            #"{"resourceType":"Observation","code":{"text":"Old"},"effectiveDateTime":"2020-01-01"}"#,
            #"{"resourceType":"Observation","code":{"text":"Instant"},"effectiveInstant":"2026-05-06T07:08:09Z"}"#,
            #"{"resourceType":"DiagnosticReport","code":{"text":"Issued"},"issued":"2025-02-03T04:05:06Z"}"#,
            #"{"resourceType":"Observation","code":{"text":"Vague"},"effectiveDateTime":"yesterday"}"#,
        ])
        #expect(entries.map(\.date) == ["2020-01-01", "2026-05-06T07:08:09Z", "2025-02-03T04:05:06Z", nil])
        #expect(entries[1].detail(.effective) == formatFHIRDate("2026-05-06"))
        #expect(entries[2].detail(.effective) == formatFHIRDate("2025-02-03"))
        let document = try Self.document("30954-2", [
            #"{"resourceType":"Observation","code":{"text":"Vague"},"effectiveDateTime":"yesterday"}"#,
            #"{"resourceType":"Observation","code":{"text":"Old"},"effectiveDateTime":"2020-01-01"}"#,
            #"{"resourceType":"Observation","code":{"text":"Instant"},"effectiveInstant":"2026-05-06T07:08:09Z"}"#,
        ])
        let results = try #require(PDFLayout.sections(of: document).first { $0.section.key == .results })
        #expect(results.others.map(\.text) == ["Instant", "Old", "Vague"])
    }

    @Test func theDocumentStatusIsRead() throws {
        let json = #"{"resourceType":"Bundle","type":"document","entry":[{"resource":{"resourceType":"Composition","status":"entered-in-error","type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"}}}]}"#
        #expect(try Document.open(Data(json.utf8)).get().status == "entered-in-error")
    }

    /// M-READ-1: an entry that cannot be found is on the page, even when nothing in the section is.
    @Test func brokenEntriesReachThePageWhenNothingResolves() throws {
        let document = try Self.document("10160-0", narrative: "Warfarin 5 mg daily", listed: 2, [])
        let section = try #require(PDFLayout.sections(of: document).first { $0.section.key == .medications })
        #expect((section.mustShow + section.others).map(\.resolved) == [false, false])
    }
}
