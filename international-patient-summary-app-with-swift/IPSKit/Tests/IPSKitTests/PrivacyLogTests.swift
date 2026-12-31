import CryptoKit
import Foundation
import Testing

@testable import IPSKit

/// Q3: errors and refusals never quote patient names, identifiers or clinical values.
@Suite struct PrivacyLogTests {
    static let canaries = ["CanaryFamilyName", "CANARY-ID-998877", "CanaryAllergen", "9876.5400"]

    static let canaryBundle = #"""
    {
      "resourceType": "Bundle",
      "type": "document",
      "entry": [
        {
          "fullUrl": "urn:uuid:c",
          "resource": {
            "resourceType": "Composition",
            "type": { "coding": [{ "system": "http://loinc.org", "code": "60591-5" }] },
            "subject": { "reference": "urn:uuid:p" },
            "section": [
              {
                "code": { "coding": [{ "system": "http://loinc.org", "code": "48765-2" }] },
                "entry": [{ "reference": "urn:uuid:a" }]
              },
              {
                "code": { "coding": [{ "system": "http://loinc.org", "code": "30954-2" }] },
                "entry": [{ "reference": "urn:uuid:o" }]
              }
            ]
          }
        },
        {
          "fullUrl": "urn:uuid:p",
          "resource": {
            "resourceType": "Patient",
            "name": [{ "family": "CanaryFamilyName" }],
            "identifier": [{ "system": "urn:example", "value": "CANARY-ID-998877" }]
          }
        },
        {
          "fullUrl": "urn:uuid:a",
          "resource": {
            "resourceType": "AllergyIntolerance",
            "criticality": "high",
            "code": { "text": "CanaryAllergen" },
            "patient": { "reference": "urn:uuid:p" }
          }
        },
        {
          "fullUrl": "urn:uuid:o",
          "resource": {
            "resourceType": "Observation",
            "status": "final",
            "code": { "text": "Glucose" },
            "valueQuantity": { "value": 9876.5400, "unit": "mg/dL" }
          }
        }
      ]
    }
    """#

    /// M-PRIV-4: the apps write no logs. A check of the messages alone cannot see one written to the
    /// console or the system log, so no source file may call anything that writes there.
    @Test func noSourceFileWritesToAConsoleOrLog() throws {
        var app = URL(filePath: #filePath)
        // IPSKitTests, Tests, IPSKit, then the app's folder.
        for _ in 0..<4 { app.deleteLastPathComponent() }
        let logging = try Regex(
            #"\b(print|debugPrint|dump|NSLog|NSLogv|os_log|os_signpost|printf|fputs|puts|Logger|OSLog|OSSignposter)\s*\(|^\s*import\s+(os|OSLog)\b|\bstandard(Error|Output)\b"#
        ).anchorsMatchLineEndings()
        var read = 0
        for folder in ["App", "IPSKit/Sources"] {
            let files = try #require(
                FileManager.default.enumerator(at: app.appending(path: folder), includingPropertiesForKeys: nil))
            for case let file as URL in files where file.pathExtension == "swift" {
                read += 1
                let source = try String(contentsOf: file, encoding: .utf8)
                #expect(try logging.firstMatch(in: source) == nil, "\(file.lastPathComponent) writes a log")
            }
        }
        #expect(read > 15, "the sources were read")
    }

    @Test func refusalsAndStoreErrorsNeverQuotePatientData() throws {
        let doc = try Document.open(Data(Self.canaryBundle.utf8)).get()
        var texts: [String] = []
        let badInputs = [
            "{\"patient\": \"\(Self.canaries.joined(separator: " "))\"",
            Self.canaryBundle.replacingOccurrences(of: "\"document\"", with: "\"collection\""),
            Self.canaryBundle.replacingOccurrences(of: "\"60591-5\"", with: "\"00000-0\""),
        ]
        for input in badInputs {
            if case .failure(let refusal) = Document.open(Data(input.utf8)) {
                texts += [refusal.code, refusal.pointer, String(describing: refusal)]
            }
        }

        let dir = FileManager.default.temporaryDirectory.appending(path: "privacy-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let keys = MemoryKeys()
        let store = EncryptedStore(directory: dir, keys: keys)
        store.writeFile = { _, _, _ in throw CocoaError(.fileWriteOutOfSpace) }
        do {
            try store.save([doc], relationships: [:])
        } catch {
            texts += [error.localizedDescription, String(describing: error)]
        }
        store.removeItem = { _ in throw CocoaError(.fileWriteNoPermission) }
        do {
            try store.clear()
        } catch {
            texts += [error.localizedDescription, String(describing: error)]
        }

        let joined = texts.joined(separator: "\n")
        for canary in Self.canaries {
            #expect(!joined.contains(canary))
        }
    }
}
