import Foundation
import IPSKit

/// Interface words from `Localizable.xcstrings` (M-I18N-1). Clinical text from a
/// document never goes through here: it is shown as the document has it.
enum L10n {
    /// A missing key shows as ⟦key⟧, which the UI tests look for.
    static func text(_ key: String, _ arguments: any CVarArg...) -> String {
        let format = Bundle.main.localizedString(forKey: key, value: "⟦\(key)⟧", table: nil)
        return arguments.isEmpty ? format : String(format: format, locale: .current, arguments: arguments)
    }

    static func refusal(_ refusal: Refusal) -> String {
        text("refusal.\(refusal.code)")
    }

    static func sectionTitle(_ key: SectionKey?) -> String {
        key.map { text("section.\($0.rawValue)") } ?? text("section.generic")
    }

    static func state(_ state: SectionState, reason: String?) -> String? {
        switch state {
        case .known: nil
        case .noneKnown: text("state.noneKnown")
        case .notRecorded: text("state.notRecorded")
        case .unavailable: reason.map { text("state.unavailableReason", $0) } ?? text("state.unavailable")
        case .omitted: text("state.omitted")
        }
    }

    /// The entry's name, or its type and "no description" when nothing names it.
    static func name(_ entry: Entry) -> String {
        entry.isNamed ? entry.text : text("entry.noConcept", entry.text)
    }

    static func details(_ entry: Entry) -> [String] {
        let stated = text("entry.patientStated")
        var lines = entry.details.map { kind, value in
            if kind == .value, !entry.resultValues.isEmpty {
                let formatted = entry.resultValues.map { part in
                    let words = part.written(
                        range: { detail(.referenceRange, $0) }, status: code, noValue: text("result.noValue"))
                    return part.patientAsserted ? "\(words) (\(stated))" : words
                }.joined(separator: "; ")
                return detail(kind, formatted)
            }
            return detail(kind, value)
        }
        if entry.unresolvedResults > 0 { lines.insert(text("entry.unresolved"), at: 0) }
        if entry.patientAsserted { lines.insert(stated, at: 0) }
        return lines.map { AppWords.render($0, appWords) }
    }

    /// The app's own words within a document's value, in the reader's language.
    private static func appWords(_ key: String, _ arguments: [String]) -> String {
        let first = arguments.first ?? ""
        switch key {
        case "frequency" where arguments.count == 3:
            let period = periodWords(arguments[1], unit: arguments[2], locale: .current)
            return text(first == "1" ? "dosage.frequencyOnce" : "dosage.frequency", first, period)
        case "asNeeded": return text("dosage.asNeeded")
        case "severity": return ["mild", "moderate", "severe"].contains(first) ? text("severity.\(first)") : first
        case "interpretation": return text("interpretation.\(first)")
        case "status": return code(first)
        case "noValue": return text("result.noValue")
        case "doNotGive": return text("detail.notToBeGiven")
        case "doNotDo": return text("detail.notToBeDone")
        case "notStated": return text("entry.notStated")
        case "partNotRead": return text("entry.partNotRead")
        case "activitiesNotShown": return text("activity.notShown", first)
        default: return first
        }
    }

    /// M-VIEW-1: that the patient has died, with the date when the document gives it.
    static func deceased(_ document: Document) -> String? {
        guard document.isDeceased else { return nil }
        return formatFHIRDate(document.deceasedDate).map { text("banner.deceasedOn", $0) } ?? text("banner.deceased")
    }

    static func detail(_ kind: DetailKind, _ value: String) -> String {
        let label = text("detail.\(kind.rawValue)")
        return value.isEmpty ? label : text("detail.format", label, kind.isCode ? code(value) : value)
    }

    /// A FHIR code in words when the catalog has it ("active" → "Active"); else the code.
    static func code(_ code: String) -> String {
        Bundle.main.localizedString(forKey: "code.\(code)", value: code, table: nil)
    }

    /// M-PEOPLE-3: a relationship in words ("My parent").
    static func relationship(_ relationship: Relationship) -> String {
        text("relationship.\(relationship.rawValue)")
    }

    /// The document's status in words, unless it is final or not given (M-VIEW-2).
    static func documentStatus(_ document: Document) -> String? {
        guard let status = document.status, status != "final" else { return nil }
        return text("detail.format", text("document.status"), code(status))
    }

    static func gender(_ code: String) -> String {
        ["male", "female", "other", "unknown"].contains(code) ? text("gender.\(code)") : code
    }
}
