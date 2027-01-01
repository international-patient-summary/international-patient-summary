import Foundation
import IPSKit
import PDFKit
import Testing

@testable import IPSApp

/// What the screen and the one-page PDF say of entries that must not mislead (M-VIEW-2, M-VIEW-4, M-PDF-1).
@MainActor
@Suite struct ClinicalReadingScreenTests {
    /// A document with a medicines section of broken references and a narrative, an allergies section like
    /// it, and a results report with a valueless and a preliminary member.
    private func document() throws -> Document {
        let section = { (code: String, extra: String) in
            #"{"code":{"coding":[{"system":"http://loinc.org","code":"\#(code)"}]},\#(extra)}"#
        }
        let sections = [
            section("48765-2", #""entry":[{"reference":"urn:uuid:gone-a"}],"text":{"div":"<div>Penicillin rash</div>"}"#),
            section("10160-0", #""entry":[{"reference":"urn:uuid:gone-m"}],"text":{"div":"<div>Warfarin 5 mg daily</div>"}"#),
            section("30954-2", #""entry":[{"reference":"urn:uuid:r"}]"#),
        ].joined(separator: ",")
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition","status":"entered-in-error",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
             "section":[\(sections)]}},
            {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}},
            {"fullUrl":"urn:uuid:r","resource":{"resourceType":"DiagnosticReport","status":"final",
             "result":[{"reference":"urn:uuid:o"},{"reference":"urn:uuid:s"}]}},
            {"fullUrl":"urn:uuid:o","resource":{"resourceType":"Observation","status":"final","code":{"text":"Culture"}}},
            {"fullUrl":"urn:uuid:s","resource":{"resourceType":"Observation","status":"preliminary",
             "code":{"text":"Smear"},"valueString":"seen","referenceRange":[{"text":"none seen"}]}}
            ]}
            """
        return try Document.open(Data(json.utf8)).get()
    }

    @Test func aLinkedResultSaysItsMissingValueStatusAndRangeInWords() throws {
        let results = try #require(document().sections.first { $0.key == .results })
        let line = L10n.details(results.entries[0]).joined(separator: "\n")
        #expect(line.contains("Culture: " + L10n.text("result.noValue")))
        let range = L10n.detail(.referenceRange, "none seen")
        #expect(line.contains("Smear: seen (\(range)); " + L10n.code("preliminary")))
    }

    @Test func aDoseTakenOnceInItsPeriodIsNotCalledTimes() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
             "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"10160-0"}]},
              "entry":[{"reference":"urn:uuid:m"}]}]}},
            {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}},
            {"fullUrl":"urn:uuid:m","resource":{"resourceType":"MedicationRequest","status":"active",
             "medicationCodeableConcept":{"text":"Drug b"},
             "dosageInstruction":[{"timing":{"repeat":{"frequency":1,"period":1,"periodUnit":"wk"}}}]}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let medicines = try #require(document.sections.first { $0.key == .medications })
        let line = L10n.details(medicines.entries[0]).joined(separator: "\n")
        #expect(line.contains("1 time every 1"))
        #expect(!line.contains("1 times"))
    }

    @Test func aDocumentEnteredInErrorSaysSoOnScreen() throws {
        let model = SummaryModel(document: try document(), store: SummaryStore(saving: nil))
        let words = L10n.text("detail.format", L10n.text("document.status"), L10n.code("entered-in-error"))
        #expect(model.banner.flatMap(\.rows).contains(.alert(words)))
    }

    /// A patient who has died, broken and mistyped safety entries, and a care plan.
    private func safetyDocument() throws -> Document {
        let section = { (code: String, refs: [String]) in
            let entries = refs.map { #"{"reference":"urn:uuid:\#($0)"}"# }.joined(separator: ",")
            return #"{"code":{"coding":[{"system":"http://loinc.org","code":"\#(code)"}]},"entry":[\#(entries)]}"#
        }
        let sections = [
            section("48765-2", ["a", "gone", "c"]), section("18776-5", ["plan"]),
        ].joined(separator: ",")
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
            {"fullUrl":"urn:uuid:c0","resource":{"resourceType":"Composition",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
             "section":[\(sections)]}},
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
            """
        return try Document.open(Data(json.utf8)).get()
    }

    /// The words expected of each, in the app's language (English in the tests).
    private func safetyWords() -> [String] {
        let other = L10n.text("alerts.otherType", "Asthma")
        let missing = L10n.text("detail.format", L10n.sectionTitle(.allergies), L10n.text("entry.unresolved"))
        return [other, missing]
    }

    @Test func theScreenSaysWhoHasDiedAndWhatTheAlertMayMiss() throws {
        let model = SummaryModel(document: try safetyDocument(), store: SummaryStore(saving: nil))
        let banner = model.banner.flatMap(\.rows)
        for words in safetyWords() { #expect(banner.contains(.alert(words)), "RR-1 \(words)") }
        let died = L10n.text("banner.deceasedOn", formatFHIRDate("2026-01-02")!)
        #expect(banner.contains(.fact(died, nil)), "RR-10")
        let allergy = try #require(try safetyDocument().sections.first { $0.key == .allergies }?.entries.first)
        let reaction = L10n.details(allergy).joined(separator: "\n")
        #expect(reaction.contains("Reaction: (Severe reaction)"), "item 6: \(reaction)")
        #expect(reaction.contains("Reaction substance: Amoxicillin"), "item 7: \(reaction)")
        let plan = try #require(try safetyDocument().sections.first { $0.key == .planOfCare }?.entries.first)
        let activities = L10n.details(plan).joined(separator: "\n")
        #expect(activities.contains(
            "Activities: Do not do: Running (Not started); Walking (Scheduled); Activities that could not be shown: 1"),
            "\(activities)")
    }

    @Test func thePDFSaysWhoHasDiedAndWhatTheBoxMayMiss() throws {
        let pdf = SummaryPDF.make(try safetyDocument())
        let page = try #require(PDFDocument(data: pdf.data)?.string).replacingOccurrences(of: "\n", with: " ")
        #expect(page.contains(L10n.text("banner.deceasedOn", formatFHIRDate("2026-01-02")!)), "RR-10")
        #expect(page.contains(L10n.text("alerts.otherType", "Asthma")), "RR-1")
        #expect(page.contains("Do not do: Running"), "02")
        #expect(page.contains("Severe reaction"), "item 6")
    }

    @Test func thePDFNamesTheStatusTheMissingEntriesAndTheirNarratives() throws {
        let pdf = SummaryPDF.make(try document())
        let page = try #require(PDFDocument(data: pdf.data)?.string)
        #expect(page.contains(L10n.code("entered-in-error")), "M-VIEW-2")
        #expect(page.components(separatedBy: L10n.text("entry.unresolved")).count == 3, "M-READ-1")
        #expect(page.contains("Penicillin rash"), "M-VIEW-6 in the box")
        #expect(page.contains("Warfarin 5 mg daily"), "M-VIEW-6")
    }
}
