import Foundation
import Testing

@testable import IPSKit

/// Who a reference means, and what an emptyReason may claim (M-READ-1, M-VIEW-5).
@Suite struct IdentitySafetyTests {
    static let patientA =
        #"{"fullUrl":"https://a.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","name":[{"family":"Alpha"}]}}"#
    static let patientB =
        #"{"fullUrl":"https://b.example/fhir/Patient/7","resource":{"resourceType":"Patient","id":"7","name":[{"family":"Beta"}]}}"#

    static func open(subject: String, entries: [String], composition: String = "") throws -> Document {
        let first = """
            {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
             "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
             "subject":{"reference":"\(subject)"}\(composition)}}
            """
        let bundle = """
            {"resourceType":"Bundle","type":"document","entry":[\(([first] + entries).joined(separator: ","))]}
            """
        return try Document.open(Data(bundle.utf8)).get()
    }

    @Test(arguments: [[patientA, patientB], [patientB, patientA]])
    func anAmbiguousSubjectIsNobodyInEitherOrder(patients: [String]) throws {
        #expect(try Self.open(subject: "Patient/7", entries: patients).patient == nil)
        let exact = try Self.open(subject: "https://b.example/fhir/Patient/7", entries: patients)
        #expect(exact.patientName == "Beta")
    }

    @Test func eachReactionKeepsItsSeverityAndAScopedNoKnownStays() throws {
        let document = try Self.open(
            subject: "urn:uuid:p",
            entries: [
                #"{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance","code":{"text":"Test peanut"},"reaction":[{"manifestation":[{"text":"Test hives"}],"severity":"severe"},{"manifestation":[{"text":"Test itch"}],"severity":"mild"}]}}"#,
                #"{"fullUrl":"urn:uuid:n","resource":{"resourceType":"AllergyIntolerance","code":{"coding":[{"system":"http://snomed.info/sct","code":"429625007","display":"No known food allergy"}]}}}"#,
            ],
            composition: #","section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},"entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:n"}]}]"#)
        let section = try #require(document.sections.first)
        #expect(section.state == .known)
        #expect(section.entries.map(\.text) == ["Test peanut", "No known food allergy"])
        let reactions = section.entries.first?.details.filter { $0.kind == .reaction }
        #expect(reactions?.map { AppWords.english($0.value) }
            == ["Test hives (Severe reaction)", "Test itch (Mild reaction)"])
    }

    @Test func aPatientAndAnAllergyContainedInTheCompositionResolve() throws {
        let document = try Self.open(
            subject: "#p", entries: [],
            composition: """
                ,"contained":[{"resourceType":"Patient","id":"p","name":[{"family":"Inside"}]},
                  {"resourceType":"AllergyIntolerance","id":"a","criticality":"high","code":{"text":"Test penicillin"}}],
                "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},"entry":[{"reference":"#a"}]}]
                """)
        #expect(document.patientName == "Inside")
        let allergies = try #require(document.sections.first { $0.key == .allergies })
        #expect(allergies.state == .known)
        #expect(allergies.entries.map(\.text) == ["Test penicillin"])
    }

    static let local = #"{"system":"https://example.org/codes","code":"nilknown","display":"Local nil"}"#
    static let withheld =
        #"{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"withheld","display":"Information Withheld"}"#

    @Test(arguments: [
        ([local, withheld], "Information Withheld"),
        ([withheld, local], "Information Withheld"),
        ([local], "Local nil"),
    ])
    func onlyAListEmptyReasonCodeCanStateAnAbsence(codings: [String], words: String) throws {
        let section = """
            ,"section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},
              "emptyReason":{"coding":[\(codings.joined(separator: ","))]}}]
            """
        let patient = #"{"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient"}}"#
        let document = try Self.open(subject: "urn:uuid:p", entries: [patient], composition: section)
        let allergies = try #require(document.sections.first { $0.key == .allergies })
        #expect(allergies.state == .unavailable)
        #expect(allergies.emptyReason == words)
    }
}
