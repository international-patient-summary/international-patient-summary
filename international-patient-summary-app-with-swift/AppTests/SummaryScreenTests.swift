import Foundation
import IPSKit
import PDFKit
import Testing
import UIKit

@testable import IPSApp

/// The summary screen (M-VIEW-*), its sharing (M-SHARE-*) and the one-page PDF (M-PDF-*),
/// on every bundled example.
@MainActor
@Suite struct SummaryScreenTests {
    private func documents() throws -> [Document] {
        try Examples.data().map { try Document.open($0).get() }
    }

    private func shown(_ document: Document) -> (UIWindow, UINavigationController, SummaryViewController) {
        let screen = SummaryViewController(document: document)
        let navigation = UINavigationController(rootViewController: UIViewController())
        navigation.pushViewController(screen, animated: false)
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = navigation
        window.makeKeyAndVisible()
        screen.loadViewIfNeeded()
        screen.view.layoutIfNeeded()
        return (window, navigation, screen)
    }

    @Test func everyExampleDrawsInAWindowWithItsHeadings() throws {
        for document in try documents() {
            let (window, _, screen) = shown(document)
            defer { withExtendedLifetime(window) {} }
            let model = screen.model
            #expect(model.banner.count >= 2, "the patient and the document, at least")
            #expect(model.banner.allSatisfy { !$0.header.isEmpty && !$0.rows.isEmpty })
            #expect(model.sections.count == document.sections.count)
            #expect(model.sections.allSatisfy { !$0.heading.isEmpty && !$0.key.isEmpty })
            #expect(screen.title == (document.patientName ?? L10n.text("summary.title")))
        }
    }

    @Test func aSectionSaysItsStatusInWordsExceptWhenItIsKnown() throws {
        var statuses: Set<String> = []
        for document in try documents() {
            let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
            for section in model.sections {
                statuses.insert(section.status.rawValue)
                #expect((section.statusLabel == nil) == (section.status == .known), "\(section.key) \(section.status)")
            }
        }
        #expect(statuses.contains("known"))
    }

    @Test func everyEntryIsOneRecordAndTheNarrativeStaysOutsideTheList() throws {
        for document in try documents() {
            let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
            for (section, source) in zip(model.sections, document.sections) {
                #expect(section.entries.count == source.entries.count, "\(section.key)")
                #expect(section.entries.allSatisfy { if case .narrative = $0 { false } else { true } })
                #expect(section.trail.allSatisfy {
                    switch $0 {
                    case .narrative, .narrativeToggle: true
                    default: false
                    }
                })
            }
        }
    }

    @Test func aNarrativeShowsAndHidesBesideItsEntries() throws {
        var toggled = 0
        for document in try documents() {
            let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
            for (index, section) in model.sections.enumerated() {
                guard case .narrativeToggle(let number, false)? = section.rows.first(where: {
                    if case .narrativeToggle = $0 { true } else { false }
                }) else { continue }
                let before = section.rows.count
                model.toggleNarrative(number)
                #expect(model.sections[index].rows.count == before + 1, "the narrative joins the section")
                #expect(model.sections[index].rows.contains(.narrativeToggle(section: number, shown: true)))
                model.toggleNarrative(number)
                #expect(model.sections[index].rows.count == before, "and leaves it again")
                toggled += 1
            }
        }
        #expect(toggled > 0, "an example has a section with entries and a narrative")
    }

    @Test func aRelationshipGivenFromTheListShowsInTheBannerAtOnce() throws {
        let store = SummaryStore(saving: nil)
        let first = try #require(try documents().first)
        let document = try store.open(first.data).get()
        let model = SummaryModel(document: document, store: store)
        func banner() -> String {
            guard case .fact(_, let detail)? = model.banner.first(where: { $0.header == L10n.text("banner.heading") })?.rows.first
            else { return "" }
            return detail ?? ""
        }
        let relationship = L10n.relationship(.parent)
        #expect(!banner().contains(relationship))
        let person = try #require(store.person(of: document.id))
        store.setRelationship(.parent, for: person)
        model.refresh()
        #expect(banner().contains(relationship))
    }

    /// The text of the PDF made for a document whose allergies section is `section`.
    private func pdfText(allergies section: String, _ resources: String = "") throws -> String {
        try #require(try pdf(allergies: section, resources).string)
    }

    /// That PDF, with `more` sections after the allergies.
    private func pdf(allergies section: String, more: String = "", _ resources: String = "") throws -> PDFDocument {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"fullUrl":"urn:uuid:c","resource":{"resourceType":"Composition",
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},"subject":{"reference":"urn:uuid:p"},
                "section":[{"code":{"coding":[{"system":"http://loinc.org","code":"48765-2"}]},\(section)}\(more)]}},
              {"fullUrl":"urn:uuid:p","resource":{"resourceType":"Patient","name":[{"text":"Alex Example"}]}}\(resources)
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        return try #require(PDFDocument(data: SummaryPDF.make(document).data))
    }

    /// The text inside the page's edges: what a reader sees, without what was drawn past them.
    private func seen(_ pdf: PDFDocument) -> String {
        (0..<pdf.pageCount).compactMap { pdf.page(at: $0) }
            .map { $0.selection(for: $0.bounds(for: .mediaBox))?.string ?? "" }.joined(separator: "\n")
    }

    /// As lines, each of which stays whole, and as one paragraph.
    @Test(arguments: [("<br/>", " is severe"), (" ", "")])
    func anAllergyTextLongerThanAPageRunsOnAndSaysSo(separator: String, reaction: String) throws {
        let lines = (1...2000).map { "Allergy\($0)\(reaction)" }
        let pdf = try pdf(
            allergies: "\"text\":{\"status\":\"additional\",\"div\":\"<div>\(lines.joined(separator: separator))</div>\"}")
        let text = seen(pdf).replacing(/\s+/, with: " ") + " "
        #expect(pdf.pageCount > 1)
        #expect(text.contains(L10n.text("pdf.continued")))
        #expect(lines.filter { !text.contains($0 + " ") } == [], "none is lost")
    }

    @Test func anAllergyTheDocumentLacksSaysSo() throws {
        let page = try pdfText(
            allergies: #""entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:gone"}]"#,
            #",{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance","code":{"text":"Penicillin"}}}"#)
        #expect(page.contains("Penicillin"))
        #expect(page.contains(L10n.text("entry.unresolved")))
    }

    @Test func planOfCareKeepsTheEntireCurrentDoseWhenTrimmed() throws {
        let dose = String(repeating: "directions ", count: 1200) + "DoseEnd"
        let document = try pdf(
            allergies: #""entry":[]"#,
            more: #",{"code":{"coding":[{"code":"18776-5"}]},"entry":[{"reference":"MedicationRequest/a"},{"reference":"MedicationStatement/b"}]}"#,
            """
            ,{"resource":{"resourceType":"MedicationRequest","id":"a","status":"active",
              "medicationCodeableConcept":{"text":"CurrentDrug"},"dosageInstruction":[{"text":"\(dose)"}]}},
             {"resource":{"resourceType":"MedicationStatement","id":"b","status":"stopped",
              "medicationCodeableConcept":{"text":"StoppedDrug"}}}
            """)
        let text = seen(document).replacing(/\s+/, with: " ")
        #expect(document.pageCount > 1)
        #expect(text.contains("CurrentDrug"))
        #expect(text.components(separatedBy: "directions").count == 1201)
        #expect(text.contains("DoseEnd"))
        #expect(!text.contains("StoppedDrug"))
    }

    @Test func reportPrintsDirectInlineAndLinkedResultsWithPrecision() throws {
        let document = try pdf(
            allergies: #""entry":[]"#,
            more: #",{"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"DiagnosticReport/r"}]}"#,
            """
            ,{"resource":{"resourceType":"DiagnosticReport","id":"r","conclusion":"Follow up","result":[{"reference":"Observation/p"}]}},
             {"resource":{"resourceType":"Observation","id":"p","code":{"text":"Panel"},"valueQuantity":{"value":4.00},
              "component":[{"code":{"text":"Part"},"valueQuantity":{"value":6.000}}],
              "hasMember":[{"reference":"Observation/m"}]}},
             {"resource":{"resourceType":"Observation","id":"m","code":{"text":"Member"},"valueQuantity":{"value":7.00}}}
            """)
        let text = seen(document).replacing(/\s+/, with: " ")
        for token in ["Follow up", "Panel: 4.00", "Part: 6.000", "Member: 7.00"] {
            #expect(text.contains(token))
        }
    }

    @Test func decisionsForecastsAndMultipleInterpretationsStayOnScreenAndInPDF() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"42348-3"}]},"entry":[{"reference":"Consent/c"},{"reference":"Consent/d"}]},
                  {"code":{"coding":[{"code":"18776-5"}]},"entry":[{"reference":"ImmunizationRecommendation/v"}]},
                  {"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"Observation/o"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"Consent","id":"c","status":"active","scope":{"text":"Records"},
                "provision":{"type":"deny","code":[{"text":"Disclosure"}]}}},
              {"resource":{"resourceType":"Consent","id":"d","scope":{"text":"Scope"},"provision":{"type":"permit"}}},
              {"resource":{"resourceType":"ImmunizationRecommendation","id":"v","recommendation":[
                {"vaccineCode":[{"text":"Vaccine A"}],"forecastStatus":{"text":"Contraindicated"}}]}},
              {"resource":{"resourceType":"Observation","id":"o","code":{"text":"Test"},
                "valueQuantity":{"value":4.00},"interpretation":[{"text":"First"},{"text":"Second"}],
                "referenceRange":[{"text":"One"},{"text":"Two"}]}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let screen = model.sections.flatMap(\.entries).compactMap { item -> String? in
            guard case .fact(let title, let detail) = item else { return nil }
            return title + " " + (detail ?? "")
        }.joined(separator: " ")
        let pdf = try #require(PDFDocument(data: SummaryPDF.make(document).data))
        for words in [screen, seen(pdf)] {
            let text = words.replacing(/\s+/, with: " ")
            for token in ["Records", L10n.detail(.deny, "Disclosure"), L10n.text("detail.permit"),
                "Vaccine A — Contraindicated", "4.00", "First; Second", "One", "Two"] {
                #expect(text.contains(token))
            }
        }
    }

    @Test func onlyTheMarkedAllergyHasPatientAttributionOnScreenAndInPDF() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"48765-2"}]},"entry":[
                  {"reference":"AllergyIntolerance/a"},{"reference":"AllergyIntolerance/b"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"AllergyIntolerance","id":"a","code":{"text":"Pollen"},"criticality":"high",
                "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}},
              {"resource":{"resourceType":"AllergyIntolerance","id":"b","code":{"text":"Pollen"},"criticality":"high"}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let label = L10n.text("entry.patientStated")
        let alerts = try #require(model.banner.first).rows.compactMap { row -> String? in
            if case .alert(let text) = row { return text }
            return nil
        }
        let entries = try #require(model.sections.first).entries.compactMap { row -> String? in
            if case .fact(_, let detail) = row { return detail }
            return nil
        }
        #expect(alerts.map { $0.contains(label) } == [true, false])
        #expect(entries.map { $0.contains(label) } == [true, false])
        let pdf = try #require(PDFDocument(data: SummaryPDF.make(document).data))
        let words = seen(pdf).filter { !$0.isWhitespace }
        #expect(words.components(separatedBy: label.filter { !$0.isWhitespace }).count == 2)
    }

    @Test func onlyTheMarkedLinkedObservationHasPatientAttributionOnScreenAndInPDF() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"DiagnosticReport/r"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"DiagnosticReport","id":"r","status":"final","code":{"text":"Glucose report"},
                "result":[{"reference":"Observation/a"},{"reference":"Observation/b"}]}},
              {"resource":{"resourceType":"Observation","id":"a","status":"final","code":{"text":"Home glucose"},
                "valueQuantity":{"value":4.00,"unit":"mmol/L"},
                "meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}}},
              {"resource":{"resourceType":"Observation","id":"b","status":"final","code":{"text":"Laboratory glucose"},
                "valueQuantity":{"value":5.50,"unit":"mmol/L"}}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let label = L10n.text("entry.patientStated")
        let item = try #require(model.sections.first?.entries.first)
        guard case .fact(_, let detail) = item else {
            Issue.record("Expected a report row")
            return
        }
        let pdf = try #require(PDFDocument(data: SummaryPDF.make(document).data))
        for words in [detail ?? "", seen(pdf)] {
            let normalized = words.replacing(/\s+/, with: " ")
            #expect(normalized.components(separatedBy: label).count == 2)
            #expect(normalized.contains("Home glucose: 4.00 mmol/L (\(label))"))
            #expect(normalized.contains("Laboratory glucose: 5.50 mmol/L"))
            #expect(!normalized.contains("Laboratory glucose: 5.50 mmol/L (\(label))"))
        }
    }

    @Test func labelsBothConditionAgesOnScreenAndInPDF() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"11450-4"}]},"entry":[{"reference":"Condition/c"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"Condition","id":"c","code":{"text":"Example condition"},
                "onsetAge":{"value":2.00,"unit":"years"},"abatementRange":{"low":{"value":5.50,"unit":"years"}}}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let item = try #require(model.sections.first?.entries.first)
        guard case .fact(_, let detail) = item else {
            Issue.record("Expected a condition row")
            return
        }
        let pdf = try #require(PDFDocument(data: SummaryPDF.make(document).data))
        for words in [detail ?? "", seen(pdf)] {
            let text = words.filter { !$0.isWhitespace }
            for line in [L10n.detail(.onset, "2.00 years"), L10n.detail(.abatement, "≥5.50 years")] {
                #expect(text.contains(line.filter { !$0.isWhitespace }))
            }
        }
    }

    @Test func incompletePanelKeepsTimeAndOneNoticeOnScreenAndInPDF() throws {
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"30954-2"}]},"entry":[{"reference":"Observation/o"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"Observation","id":"o","code":{"text":"Sample"},"effectivePeriod":{"end":"2025-12"},
                "valueTime":"08:09:10.0400","component":[{"code":{"text":"Date"},"valueDateTime":"2027-03-07"},
                {"code":{"text":"Window"},"valuePeriod":{"start":"2026-02","end":"2026-03"}}],
                "hasMember":[{"reference":"Observation/gone"},{"reference":"Patient/p"}]}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let item = try #require(model.sections.first?.entries.first)
        guard case .fact(_, let detail) = item else {
            Issue.record("Expected a result row")
            return
        }
        let pdf = try #require(PDFDocument(data: SummaryPDF.make(document).data))
        for words in [detail ?? "", seen(pdf)] {
            let text = words.replacing(/\s+/, with: " ")
            #expect(text.components(separatedBy: L10n.text("entry.unresolved")).count == 2)
            for token in ["08:09:10.0400", "2027-03-07", "2026-02 – 2026-03", "… – 2025-12"] {
                #expect(text.contains(token))
            }
        }
    }

    @Test func aSectionLeftOutForWantOfRoomIsNamed() throws {
        let story = (1...400).map { "Line \($0)" }.joined(separator: "<br/>")
        let pdf = try pdf(
            allergies: #""entry":[{"reference":"urn:uuid:a"}]"#,
            more: """
                ,{"title":"Story","code":{"coding":[{"system":"http://loinc.org","code":"81338-6"}]},
                  "text":{"status":"additional","div":"<div>\(story)</div>"}}
                """,
            #",{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance","code":{"text":"Penicillin"}}}"#)
        let text = seen(pdf)
        #expect(pdf.pageCount == 1)
        #expect(text.contains("Penicillin"))
        #expect(text.contains(L10n.text("pdf.sectionNotShown")))
        #expect(text.contains(L10n.text("pdf.notShown", L10n.sectionTitle(.patientStory))))
    }

    @Test func anAllergyWrittenOnlyAsTextIsOnThePage() throws {
        let page = try pdfText(
            allergies: #""text":{"status":"additional","div":"<div>Penicillin: anaphylaxis</div>"}"#)
        #expect(page.contains("Penicillin: anaphylaxis"))
        #expect(page.contains(L10n.text("state.narrativeOnly")))
        #expect(!page.contains(L10n.text("state.notRecorded")))
    }

    @Test func anEntryNothingNamesSaysSo() throws {
        let page = try pdfText(
            allergies: #""entry":[{"reference":"urn:uuid:a"}]"#,
            #",{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance"}}"#)
        #expect(page.contains(L10n.text("entry.noConcept", "AllergyIntolerance")))
    }

    @Test func aPatientReportedAbsenceKeepsItsSourceInTheBoxAndBody() throws {
        let meta = #""meta":{"security":[{"system":"http://terminology.hl7.org/CodeSystem/v3-ObservationValue","code":"PATAST"}]}"#
        let page = try pdf(
            allergies: #""entry":[{"reference":"urn:uuid:a"}]"#,
            more: #",{"code":{"coding":[{"code":"11450-4"}]},"entry":[{"reference":"urn:uuid:b"}]}"#,
            """
            ,{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance",\(meta),"code":{"coding":[
              {"system":"http://snomed.info/sct","code":"429625007","display":"No known food allergy"}]}}},
            {"fullUrl":"urn:uuid:b","resource":{"resourceType":"Condition",\(meta),"code":{"coding":[
              {"system":"http://snomed.info/sct","code":"160245001","display":"No current problems"}]}}}
            """)
        let text = seen(page).filter { !$0.isWhitespace }
        for key in ["state.noneKnown", "entry.patientStated"] {
            #expect(text.components(separatedBy: L10n.text(key).filter { !$0.isWhitespace }).count == 3)
        }
    }

    @Test func aScopedNoKnownBesideAnAllergyIsOnThePage() throws {
        let page = try pdfText(
            allergies: #""entry":[{"reference":"urn:uuid:a"},{"reference":"urn:uuid:n"}]"#,
            #"""
            ,{"fullUrl":"urn:uuid:a","resource":{"resourceType":"AllergyIntolerance","code":{"text":"Penicillin"}}},
            {"fullUrl":"urn:uuid:n","resource":{"resourceType":"AllergyIntolerance","code":{"coding":[
              {"system":"http://snomed.info/sct","code":"429625007","display":"No known food allergy"}]}}}
            """#)
        #expect(page.contains("Penicillin"))
        #expect(page.contains("No known food allergy"))
    }

    @Test func theOnePagePDFIsOnePageNamedByTheDocumentDate() throws {
        for document in try documents() {
            let pdf = SummaryPDF.make(document, now: Date(timeIntervalSince1970: 1_700_000_000))
            let read = try #require(PDFDocument(data: pdf.data))
            #expect(read.pageCount == 1)
            #expect(pdf.name.hasSuffix(".pdf"))
            #expect(pdf.name.contains(document.patientName ?? "\u{0}") == false, "never the patient's name")
        }
    }

    private typealias Handler = @convention(block) (UIAlertAction) -> Void

    /// A presentation or dismissal finishes on a later turn of the run loop.
    private func settle() async throws { try await Task.sleep(for: .milliseconds(300)) }

    private func perform(_ title: String, in screen: SummaryViewController) throws {
        let menu = try #require(screen.navigationItem.rightBarButtonItem?.menu)
        let action = try #require(menu.children.compactMap { $0 as? UIAction }.first { $0.title == title })
        action.performWithSender(nil, target: nil)
    }

    private func shared() -> [String] {
        // Each share owns a directory of its own (M-PDF-3).
        let files = FileManager.default.enumerator(at: AppDelegate.shareDirectory, includingPropertiesForKeys: nil)
        return (files?.allObjects as? [URL] ?? []).map(\.lastPathComponent)
    }

    @Test func aShareThatCannotBeWrittenSaysSo() async throws {
        let store = SummaryStore.shared
        store.clear()
        defer { store.clear() }
        let document = try #require(try documents().first)
        store.open(document.data)
        let (window, _, screen) = shown(document)
        defer { withExtendedLifetime(window) {} }
        // A file where the share directory should be: nothing can be written under it.
        try? FileManager.default.removeItem(at: AppDelegate.shareDirectory)
        try Data("x".utf8).write(to: AppDelegate.shareDirectory.deletingLastPathComponent().appending(path: "share", directoryHint: .notDirectory))
        defer { try? FileManager.default.removeItem(at: AppDelegate.shareDirectory) }
        try perform(L10n.text("summary.share.file"), in: screen)
        try await settle()
        let alert = try #require(screen.presentedViewController as? UIAlertController)
        #expect(alert.title == L10n.text("share.failed"))
        screen.dismiss(animated: false)
        try await settle()
    }

    @Test func sharingWritesTheFileOrThePDFAndAsksFirstWithSeveralPeople() async throws {
        let store = SummaryStore.shared
        store.clear()
        defer { store.clear() }
        let document = try #require(try documents().first)
        store.open(document.data)
        let (window, _, screen) = shown(document)
        defer { withExtendedLifetime(window) {} }
        #expect(!store.hasSeveralPeople)

        // One person: the file, or the PDF, is written for the share sheet at once.
        try perform(L10n.text("summary.share.file"), in: screen)
        try await settle()
        #expect(shared().contains("international-patient-summary.json"))
        screen.dismiss(animated: false)
        try await settle()
        try perform(L10n.text("summary.share.pdf"), in: screen)
        try await settle()
        #expect(shared().contains { $0.hasSuffix(".pdf") })
        screen.dismiss(animated: false)
        try await settle()

        // Several people: it asks whose summary this is first, and shares once confirmed.
        for other in Examples.data() { store.open(other) }
        #expect(store.hasSeveralPeople)
        try perform(L10n.text("summary.share.file"), in: screen)
        try await settle()
        let alert = try #require(screen.presentedViewController as? UIAlertController)
        #expect(alert.actions.count == 2)
        let confirm = try #require(alert.actions.first { $0.style == .default })
        let handler = try #require(confirm.value(forKey: "handler"))
        unsafeBitCast(handler as AnyObject, to: Handler.self)(confirm)
        try await settle()
        #expect(shared().contains("international-patient-summary.json"))
    }

    @Test func anUnresolvedEntryAndAnUnbrokenLongAllergyStayVisibleOnScreenAndInPDF() throws {
        let token = String(repeating: "A", count: 8_000)
        let json = """
            {"resourceType":"Bundle","type":"document","entry":[
              {"resource":{"resourceType":"Composition","subject":{"reference":"Patient/p"},
                "type":{"coding":[{"system":"http://loinc.org","code":"60591-5"}]},
                "section":[{"code":{"coding":[{"code":"48765-2"}]},
                  "entry":[{"reference":"AllergyIntolerance/missing"},{"reference":"AllergyIntolerance/long"}]}]}},
              {"resource":{"resourceType":"Patient","id":"p"}},
              {"resource":{"resourceType":"AllergyIntolerance","id":"long","code":{"text":"\(token)"}}}
            ]}
            """
        let document = try Document.open(Data(json.utf8)).get()
        let model = SummaryModel(document: document, store: SummaryStore(saving: nil))
        let entries = try #require(model.sections.first).entries
        #expect(entries.contains { if case .note(let text) = $0 { return text == L10n.text("entry.unresolved") } else { return false } })
        let made = SummaryPDF.make(document)
        let pdf = try #require(PDFDocument(data: made.data))
        #expect(pdf.pageCount >= 2)
        let text = seen(pdf)
        #expect(text.contains(L10n.text("entry.unresolved")))
        #expect(text.contains("AAAA"))
    }
}
