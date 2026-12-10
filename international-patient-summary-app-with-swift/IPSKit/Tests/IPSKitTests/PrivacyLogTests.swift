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
        store.removeDirectory = { _ in throw CocoaError(.fileWriteNoPermission) }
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
