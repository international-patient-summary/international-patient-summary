import Foundation
import Testing

@testable import IPSKit

/// The cases every reader must agree on (spec/fixtures, at the repository root).
@Suite struct SharedFixturesTests {
    static let states: [SectionState: String] = [
        .known: "known", .noneKnown: "none-known", .notRecorded: "not-recorded",
        .unavailable: "unavailable", .omitted: "omitted",
    ]

    @Test func bloodTypingIncludesAllFourMembers() throws {
        let document = try DocumentTests.open("IPS-examples-Bundle-01")
        let section = try #require(document.sections.first { $0.key == .results })
        let panel = try #require(section.entries.first { $0.text == "Blood typing" })
        let values = try #require(panel.detail(.value)).components(separatedBy: "; ")
        #expect(values.map { $0.components(separatedBy: ": ").last } == [
            "Blood group A Rh(D) positive", "Positive", "Positive", "Negative",
        ])
    }

    @Test func everyCaseReadsAsTheOtherReadersReadIt() throws {
        var root = URL(filePath: #filePath)
        // IPSKitTests, Tests, IPSKit, the app's folder, then the repository root.
        for _ in 0..<5 { root.deleteLastPathComponent() }
        let data = try Data(contentsOf: root.appending(path: "spec/fixtures/readers.json"))
        let file = try #require(try JSONSerialization.jsonObject(with: data) as? [String: Any])
        // Foundation JSONSerialization strips a leading U+FEFF from a string.
        let checks = try #require(try JSON.parse(data)["subjectChecks"]?.items)
        for check in checks {
            let reference = try #require(check["reference"]?.string)
            let refusal = CheckTests.refusal(CheckTests.composition { $0["subject"] = ["reference": reference] })
            #expect(refusal == (check["accepted"] == .bool(true) ? nil : Refusal.noSubject), "\(reference.unicodeScalars.map(\.value))")
        }
        let cases = try #require(file["cases"] as? [[String: Any]])
        #expect(!cases.isEmpty)
        for item in cases {
            let name = Comment(rawValue: try #require(item["name"] as? String))
            let bundle = try JSONSerialization.data(withJSONObject: try #require(item["bundle"]))
            let document = try Document.open(bundle).get()
            #expect(document.patientName == item["patient"] as? String, name)
            for key in [SectionKey.medications, .devices] {
                if let expected = item[key.rawValue] as? [String] {
                    let section = try #require(document.sections.first { $0.key == key })
                    #expect(section.state == .known, name)
                    #expect(section.entries.map(\.text) == expected, name)
                }
            }
            if let expected = item["results"] as? [String] {
                let section = try #require(document.sections.first { $0.key == .results })
                #expect(section.entries.count == 1, name)
                #expect(section.entries.first?.detail(.value) == expected.joined(separator: "; "), name)
            }
            guard let allergies = item["allergies"] as? [String: Any] else { continue }
            let section = try #require(document.sections.first { $0.key == .allergies })
            #expect(Self.states[section.state] == allergies["state"] as? String, name)
            #expect(section.entries.map(\.text) == allergies["entries"] as? [String], name)
            if let alert = allergies["alert"] as? [String] {
                #expect(document.highCriticalityAllergies == alert, name)
            }
        }
    }
}
