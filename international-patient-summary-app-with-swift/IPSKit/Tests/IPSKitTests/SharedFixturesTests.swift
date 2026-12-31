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
        // Foundation JSONSerialization changes decimal tokens and strips leading U+FEFF.
        let file = try JSON.parse(data)
        for probe in try #require(file["jsonChecks"]?.items) {
            let text = try #require(probe["text"]?.string)
            let name = Comment(rawValue: try #require(probe["name"]?.string))
            let expected: Refusal = probe["accepted"] == .bool(true) ? .notABundle : .notJSON
            guard case .failure(let refusal) = check(Data(text.utf8)) else {
                Issue.record(name)
                continue
            }
            #expect(refusal == expected, name)
        }
        for pair in try #require(file["nameChecks"]?.items) {
            let left = try #require(pair["left"]?.string)
            let right = try #require(pair["right"]?.string)
            let a = try PeopleTests.summary(name: (left, "Example"), birthDate: "2000-01-01")
            let b = try PeopleTests.summary(name: (right, "Example"), birthDate: "2000-01-01")
            let c = try PeopleTests.summary(name: (right, "Example"), birthDate: "2000-01-02")
            #expect(people([a, b, c]).count == (pair["same"] == .bool(true) ? 2 : 3))
        }
        let checks = try #require(file["subjectChecks"]?.items)
        for check in checks {
            let reference = try #require(check["reference"]?.string)
            let refusal = CheckTests.refusal(CheckTests.composition { $0["subject"] = ["reference": reference] })
            #expect(refusal == (check["accepted"] == .bool(true) ? nil : Refusal.noSubject), "\(reference.unicodeScalars.map(\.value))")
        }
        let cases = try #require(file["cases"]?.items)
        #expect(!cases.isEmpty)
        for item in cases {
            let name = Comment(rawValue: try #require(item["name"]?.string))
            let bundle = try #require(item["bundle"])
            #expect(checkIPS(bundle) == nil, name)
            let document = Document(data: Data(), bundle: bundle)
            #expect(document.patientName == item["patient"]?.string, name)
            if let expected = item["narratives"]?.items.compactMap(\.string) {
                #expect(document.sections.compactMap(\.narrative) == expected, name)
            }
            if let expected = item["authors"]?.items.compactMap(\.string) {
                #expect(document.authors == expected, name)
            }
            if let expected = item["identifierLabels"]?.items.compactMap(\.string) {
                #expect(document.identifiers.map { $0.system } == expected, name)
            }
            for key in [SectionKey.medications, .devices, .alerts, .planOfCare] {
                if let expected = item[key.rawValue]?.items.compactMap(\.string) {
                    let section = try #require(document.sections.first { $0.key == key })
                    #expect(section.state == .known, name)
                    #expect(section.entries.map(\.text) == expected, name)
                }
            }
            if let expected = item["results"]?.items.compactMap(\.string) {
                let section = try #require(document.sections.first { $0.key == .results })
                #expect(section.entries.count == 1, name)
                let row = try #require(section.entries.first)
                #expect(row.detail(.value) == expected.joined(separator: "; "), name)
                #expect(row.unresolvedResults == (item["unresolvedResults"]?.number.flatMap(Int.init) ?? 0), name)
                if let flags = item["resultsPatientAsserted"]?.items.compactMap(\.bool) {
                    #expect(!row.patientAsserted, name)
                    #expect(row.resultValues.map(\.patientAsserted) == flags, name)
                }
            }
            if let expected = item["consent"]?.items.compactMap(\.string) {
                let section = try #require(document.sections.first { $0.key == .advanceDirectives })
                let row = try #require(section.entries.first)
                let decisions = row.details.filter { [.permit, .deny, .consent].contains($0.kind) }
                #expect(decisions.map { $0.kind.rawValue + " " + $0.value } == expected, name)
            }
            if let expected = item["periods"]?.items.compactMap(\.string) {
                let actual = document.sections.flatMap(\.entries).compactMap { $0.detail(.effective) ?? $0.detail(.occurrence) }
                #expect(actual == expected, name)
            }
            if let expected = item["timing"]?.items {
                let rows = document.sections.filter { $0.key == .problems || $0.key == .allergies }.flatMap(\.entries)
                let actual = rows.map { row in
                    [row.detail(.onset), row.detail(.abatement)].compactMap { $0?.filter { !$0.isWhitespace } }
                }
                #expect(actual == expected.map { $0.items.compactMap { $0.string?.filter { !$0.isWhitespace } } }, name)
            }
            if let expected = item["documentStatus"]?.string {
                #expect(document.status == expected, name)
            }
            if let flags = item["notToBeDone"] {
                for key in SectionKey.allCases {
                    guard let expected = flags[key.rawValue]?.items.compactMap(\.bool) else { continue }
                    let section = try #require(document.sections.first { $0.key == key })
                    let marked = section.entries.map { entry in
                        entry.details.contains { ["notToBeGiven", "notToBeDone"].contains($0.kind.rawValue) }
                    }
                    #expect(marked == expected, name)
                }
            }
            if item["resultNames"] != nil || item["resultRanges"] != nil {
                let section = try #require(document.sections.first { $0.key == .results })
                let value = try #require(section.entries.first?.detail(.value), name)
                for words in (item["resultNames"]?.items ?? []) + (item["resultRanges"]?.items ?? []) {
                    #expect(value.contains(try #require(words.string)), name)
                }
            }
            if let expected = item["dosageLines"]?.items {
                let section = try #require(document.sections.first { $0.key == .medications })
                let lines = section.entries.map { entry in
                    entry.details.filter { $0.kind == .dosage }
                        .map { AppWords.english($0.value).replacingOccurrences(of: "\u{a0}", with: " ") }
                }
                #expect(lines == expected.map { $0.items.compactMap(\.string) }, name)
                let incomplete = section.entries.map { $0.details.contains { $0.kind == .dosageIncomplete } }
                #expect(incomplete == item["dosageIncomplete"]?.items.compactMap(\.bool), name)
            }
            if let expected = item["activities"]?.items.compactMap(\.string) {
                let section = try #require(document.sections.first { $0.key == .planOfCare })
                let actual = section.entries.compactMap { $0.detail(.activities).map(AppWords.english) }
                #expect(actual == expected, name)
            }
            if let expected = item["reactionSubstances"]?.string {
                let section = try #require(document.sections.first { $0.key == .allergies })
                let actual = section.entries.first?.detail(.reactionSubstance).map(AppWords.english)
                #expect(actual == expected, name)
            }
            if let counts = item["unresolvedSafety"] {
                for key in [SectionKey.allergies, .alerts] {
                    let expected = counts[key.rawValue]?.number.flatMap(Int.init) ?? 0
                    #expect(document.unresolvedSafetySections.filter { $0 == key }.count == expected, name)
                }
            }
            if let expected = item["otherSafetyEntries"]?.items.compactMap(\.string) {
                #expect(document.otherSafetyEntries.map(\.entry.text) == expected, name)
            }
            if let expected = item["resultText"]?.items.compactMap(\.string) {
                let section = try #require(document.sections.first { $0.key == .results })
                let words = AppWords.english(section.entries.first?.detail(.value) ?? "")
                for text in expected { #expect(words.contains(text), name) }
            }
            guard let allergies = item["allergies"] else { continue }
            let section = try #require(document.sections.first { $0.key == .allergies })
            #expect(Self.states[section.state] == allergies["state"]?.string, name)
            let names = section.entries.map { $0.isNamed ? $0.text : nil }
            #expect(names == allergies["entries"]?.items.map(\.string), name)
            if let flags = allergies["patientAsserted"]?.items.compactMap(\.bool) {
                #expect(section.entries.map(\.patientAsserted) == flags, name)
                #expect(document.highCriticalityEntries.map(\.patientAsserted) == flags, name)
            }
            if let alert = allergies["alert"]?.items.map({ $0.string ?? "AllergyIntolerance" }) {
                #expect(document.highCriticalityAllergies == alert, name)
            }
        }
    }
}
