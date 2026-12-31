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

    @Test func aDocumentEnteredInErrorSaysSoOnScreen() throws {
        let model = SummaryModel(document: try document(), store: SummaryStore(saving: nil))
        let words = L10n.text("detail.format", L10n.text("document.status"), L10n.code("entered-in-error"))
        #expect(model.banner.flatMap(\.rows).contains(.alert(words)))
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
