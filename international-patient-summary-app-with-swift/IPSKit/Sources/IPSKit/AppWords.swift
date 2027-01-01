import Foundation

/// The app's own words within a value the document supplies ("10 mg, 2 times every 1 week"): the reader marks
/// each as a key and its arguments, and whoever shows the value words them in the reader's language (M-I18N-1).
/// The marks are private-use characters; a span that is not one of the app's keys is left as written.
public enum AppWords {
    private static let open: Unicode.Scalar = "\u{E000}"
    private static let separator: Unicode.Scalar = "\u{E001}"
    private static let close: Unicode.Scalar = "\u{E002}"

    private static let keys: Set<String> = [
        "frequency", "asNeeded", "severity", "interpretation", "status", "noValue", "doNotGive",
        "doNotDo", "notStated", "partNotRead", "activitiesNotShown",
    ]

    static func token(_ key: String, _ arguments: String...) -> String {
        var token = String(open) + key
        for argument in arguments { token += String(separator) + argument }
        return token + String(close)
    }

    /// `value` with each mark replaced by the words `words` gives for it.
    public static func render(_ value: String, _ words: (_ key: String, _ arguments: [String]) -> String) -> String {
        guard value.unicodeScalars.contains(open) else { return value }
        var output = String.UnicodeScalarView()
        var marked: String.UnicodeScalarView?
        for scalar in value.unicodeScalars {
            if scalar == open {
                marked = .init()
            } else if scalar == close, let parts = marked?.split(separator: separator, omittingEmptySubsequences: false) {
                let strings = parts.map { String($0) }
                if keys.contains(strings[0]) {
                    output.append(contentsOf: words(strings[0], Array(strings.dropFirst())).unicodeScalars)
                } else {
                    // The document's own characters.
                    output.append(open)
                    output.append(contentsOf: marked ?? .init())
                    output.append(close)
                }
                marked = nil
            } else if marked != nil {
                marked?.append(scalar)
            } else {
                output.append(scalar)
            }
        }
        if let marked { output.append(contentsOf: marked) }
        return String(output)
    }

    /// The web viewer's US English, for tests and for anything not shown to a reader.
    public static func english(_ value: String) -> String { render(value, englishWords) }

    /// Interpretation codes the app has words for (the web viewer's `interpretation` messages).
    static let interpretations: [String: String] = [
        "N": "Normal", "A": "Abnormal", "AA": "Critically abnormal", "H": "High", "HH": "Critically high",
        "HU": "Significantly high", "L": "Low", "LL": "Critically low", "LU": "Significantly low",
        "POS": "Positive", "NEG": "Negative", "IND": "Indeterminate", "DET": "Detected", "ND": "Not detected",
        "U": "Significant change up", "D": "Significant change down", "B": "Better", "W": "Worse",
        "S": "Susceptible", "R": "Resistant", "I": "Intermediate",
    ]

    private static let statuses: [String: String] = [
        "active": "Active", "cancelled": "Cancelled", "completed": "Completed", "draft": "Draft",
        "entered-in-error": "Entered in error", "in-progress": "In progress", "not-started": "Not started",
        "on-hold": "On hold", "revoked": "Revoked", "scheduled": "Scheduled", "stopped": "Stopped",
        "unknown": "Unknown",
    ]

    private static func englishWords(_ key: String, _ arguments: [String]) -> String {
        let first = arguments.first ?? ""
        switch key {
        case "frequency" where arguments.count == 3:
            let period = periodWords(arguments[1], unit: arguments[2], locale: Locale(identifier: "en_US"))
            return "\(first) \(first == "1" ? "time" : "times") every \(period)"
        case "asNeeded": return "as needed"
        case "severity":
            return ["mild": "Mild reaction", "moderate": "Moderate reaction", "severe": "Severe reaction"][first] ?? first
        case "interpretation": return interpretations[first] ?? first
        case "status": return statuses[first] ?? first
        case "noValue": return "No readable value"
        case "doNotGive": return "Do not give"
        case "doNotDo": return "Do not do"
        case "notStated": return "Not stated"
        case "partNotRead": return "Part of this entry could not be read"
        case "activitiesNotShown": return "Activities that could not be shown: \(first)"
        default: return first
        }
    }
}

/// "1 week", "8 hours": a whole period of a FHIR time unit in the reader's words; any other as written.
public func periodWords(_ period: String, unit: String, locale: Locale) -> String {
    let units: [String: (NSCalendar.Unit, WritableKeyPath<DateComponents, Int?>)] = [
        "s": (.second, \.second), "min": (.minute, \.minute), "h": (.hour, \.hour), "d": (.day, \.day),
        "wk": (.weekOfMonth, \.weekOfMonth), "mo": (.month, \.month), "a": (.year, \.year),
    ]
    let written = "\(period) \(unit)"
    guard let (calendarUnit, component) = units[unit], let count = Int(period) else { return written }
    var components = DateComponents()
    components[keyPath: component] = count
    var calendar = Calendar(identifier: .gregorian)
    calendar.locale = locale
    let formatter = DateComponentsFormatter()
    formatter.calendar = calendar
    formatter.unitsStyle = .full
    formatter.allowedUnits = calendarUnit
    formatter.zeroFormattingBehavior = .pad
    return formatter.string(from: components) ?? written
}
