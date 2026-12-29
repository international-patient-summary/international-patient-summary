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
                    part.patientAsserted ? "\(part.text) (\(stated))" : part.text
                }.joined(separator: "; ")
                return detail(kind, formatted)
            }
            return detail(kind, value)
        }
        if entry.unresolvedResults > 0 { lines.insert(text("entry.unresolved"), at: 0) }
        if entry.patientAsserted { lines.insert(stated, at: 0) }
        return lines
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

    static func gender(_ code: String) -> String {
        ["male", "female", "other", "unknown"].contains(code) ? text("gender.\(code)") : code
    }
}
