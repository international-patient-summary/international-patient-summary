import Foundation

// Writing FHIR datatypes for people (spec M-VIEW-7). These decide how a value
// is written, never what it is: no unit conversion, rounding or terminology.

let systemLabels: [String: String] = [
    "http://snomed.info/sct": "SNOMED CT",
    "http://loinc.org": "LOINC",
    "http://www.whocc.no/atc": "ATC",
    "http://hl7.org/fhir/sid/icd-10": "ICD-10",
    "http://hl7.org/fhir/sid/icd-10-cm": "ICD-10-CM",
    "http://id.who.int/icd/release/11/mms": "ICD-11",
    "http://hl7.org/fhir/sid/cvx": "CVX",
    "http://www.nlm.nih.gov/research/umls/rxnorm": "RxNorm",
    "http://unitsofmeasure.org": "UCUM",
    "http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips": "IPS absent/unknown",
    "http://terminology.hl7.org/CodeSystem/list-empty-reason": "List empty reason",
    "http://terminology.hl7.org/CodeSystem/data-absent-reason": "Data absent reason",
    "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation": "v3 ObservationInterpretation",
    "http://terminology.hl7.org/CodeSystem/v3-ActCode": "v3 ActCode",
    "http://terminology.hl7.org/CodeSystem/v3-Confidentiality": "v3 Confidentiality",
    "http://standardterms.edqm.eu": "EDQM",
    "urn:oid:1.2.36.1.2001.1005.17": "AMT",
    "http://hl7.org/fhir/sid/ndc": "NDC",
    "http://hl7.org/fhir/sid/us-ssn": "US SSN",
    "https://fhir.nhs.uk/Id/nhs-number": "NHS number",
]

/// A short name for a code system URI; the URI itself when it has none.
public func systemLabel(_ system: String?) -> String {
    guard let system else { return "" }
    return systemLabels[system] ?? system
}

/// The words for a CodeableConcept: `coding.display`, then `text`, then `system|code`.
public func displayOf(_ concept: JSON?) -> String? {
    guard let concept else { return nil }
    let codings = concept["coding"]?.items ?? []
    if let display = codings.lazy.compactMap({ $0["display"]?.text }).first { return display }
    if let text = concept["text"]?.text { return text }
    if let coding = codings.first(where: { $0["code"]?.text != nil }), let code = coding["code"]?.text {
        if let system = coding["system"]?.text { return "\(systemLabel(system))|\(code)" }
        return code
    }
    return nil
}

/// The code of a status concept (`clinicalStatus`, `verificationStatus`), such as
/// "active": the app puts it in words. Falls back to the display, then `text`.
public func statusCode(_ concept: JSON?) -> String? {
    let codings = concept?["coding"]?.items ?? []
    return codings.lazy.compactMap { $0["code"]?.text }.first
        ?? codings.lazy.compactMap { $0["display"]?.text }.first ?? concept?["text"]?.text
}

public let allergyClinicalSystem = "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical"
public let allergyVerificationSystem = "http://terminology.hl7.org/CodeSystem/allergyintolerance-verification"
public let conditionClinicalSystem = "http://terminology.hl7.org/CodeSystem/condition-clinical"
public let conditionVerificationSystem = "http://terminology.hl7.org/CodeSystem/condition-ver-status"

/// Status code from `system`, or a bare coding without a `system`. Codings from
/// other systems are ignored so local codes do not mask standard FHIR statuses.
public func fhirStatusCode(_ concept: JSON?, system: String) -> String? {
    let codings = concept?["coding"]?.items ?? []
    return codings.first { $0["system"]?.text == system && $0["code"]?.text != nil }?["code"]?.text
        ?? codings.first { $0["system"]?.text == nil && $0["code"]?.text != nil }?["code"]?.text
}

/// The display of the first concept in an array that has one.
public func displayOfAny(_ concepts: JSON?) -> String? {
    concepts?.items.lazy.compactMap(displayOf).first
}

/// Pick the first readable name in the highest-priority use category.
public func formatHumanName(_ names: JSON?) -> String? {
    var best: String?
    var bestRank = 4
    for name in names?.items ?? [] {
        let rank = switch name["use"]?.string {
        case "official": 0
        case "usual": 1
        case "old", "maiden": 3
        default: 2
        }
        if rank < bestRank, let words = nameText(name) {
            if rank == 0 { return words }
            best = words
            bestRank = rank
        }
    }
    return best
}

private func nameText(_ name: JSON) -> String? {
    if let text = name["text"]?.text { return text }
    let given = (name["given"]?.items ?? []).compactMap(\.text)
    let family = name["family"]?.text
    guard !given.isEmpty || family != nil else { return nil }
    let parts = (name["prefix"]?.items ?? []).compactMap(\.text)
        + given + [family].compactMap { $0 } + (name["suffix"]?.items ?? []).compactMap(\.text)
    return parts.joined(separator: " ")
}

/// The parts of a FHIR date, dateTime or instant: year, and month and day when given.
public struct FHIRDate: Sendable, Equatable {
    public let year: Int
    public let month: Int?
    public let day: Int?

    public init?(_ text: String?) {
        guard let text else { return nil }
        let dateTime = text.split(separator: "T", maxSplits: 1, omittingEmptySubsequences: false)
        if dateTime.count == 2 {
            // Validate FHIR time component: HH:MM:SS(.frac)?(Z|[+-]HH:MM)
            let time = String(dateTime[1])
            let pattern = #"^([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d+)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$"#
            guard time.range(of: pattern, options: .regularExpression) != nil else { return nil }
        }
        let digits = String(dateTime[0])
        guard [4, 7, 10].contains(digits.count), dateTime.count == 1 || digits.count == 10 else { return nil }
        let characters = Array(digits)
        guard characters.enumerated().allSatisfy({ index, character in
            (index == 4 || index == 7) ? character == "-" : character.isNumber
        }) else { return nil }
        let parts = digits.split(separator: "-", omittingEmptySubsequences: false).map { Int($0) }
        guard let year = parts.first ?? nil, (1...9999).contains(year) else { return nil }
        self.year = year
        month = parts.count > 1 ? parts[1].flatMap { (1...12).contains($0) ? $0 : nil } : nil
        day = month != nil && parts.count > 2 ? parts[2].flatMap { (1...31).contains($0) ? $0 : nil } : nil
        guard parts.count == 1 || month != nil, parts.count < 3 || day != nil else { return nil }
        if let month, let day {
            var calendar = Calendar(identifier: .gregorian)
            calendar.timeZone = TimeZone(identifier: "UTC")!
            guard let date = calendar.date(from: DateComponents(year: year, month: month, day: day)),
                calendar.dateComponents([.year, .month, .day], from: date)
                    == DateComponents(year: year, month: month, day: day)
            else { return nil }
        }
    }
}

/// A FHIR date written with the month as text ("11 December 2017"), so it cannot be
/// read two ways. Partial dates stay partial. The time of day is not shown.
public func formatFHIRDate(_ text: String?, locale: Locale = .current) -> String? {
    guard let source = text?.trimmingCharacters(in: .whitespacesAndNewlines), !source.isEmpty else { return nil }
    guard let date = FHIRDate(source) else { return source }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "UTC")!
    let components = DateComponents(year: date.year, month: date.month ?? 1, day: date.day ?? 1)
    guard let instant = calendar.date(from: components) else { return nil }
    let formatter = DateFormatter()
    formatter.calendar = calendar
    formatter.timeZone = calendar.timeZone
    formatter.locale = locale
    let template = date.day != nil ? "dMMMMy" : date.month != nil ? "MMMMy" : "y"
    formatter.setLocalizedDateFormatFromTemplate(template)
    return formatter.string(from: instant)
}

/// The age for a clinician (spec M-VIEW-1): days under 28 days; weeks and days under a year; months and days under
/// two; years and months under 18; then years alone. Whole calendar units from a full birth date to `today`, in the
/// reader's words; a zero second part is left out. nil for a partial, invalid or future birth date.
public func ageText(
    birthDate: String?, today: Date = Date(), locale: Locale = .current,
    timeZone: TimeZone = TimeZone(identifier: "UTC")!
) -> String? {
    guard let birthDate, birthDate.count == 10,
        let birth = FHIRDate(birthDate), let month = birth.month, let day = birth.day
    else { return nil }
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = TimeZone(identifier: "UTC")!
    calendar.locale = locale
    var todayCalendar = Calendar(identifier: .gregorian)
    todayCalendar.timeZone = timeZone
    let todayParts = todayCalendar.dateComponents([.year, .month, .day], from: today)
    guard let born = calendar.date(from: DateComponents(year: birth.year, month: month, day: day)),
        let now = calendar.date(from: DateComponents(year: todayParts.year, month: todayParts.month, day: todayParts.day))
    else { return nil }
    guard now >= born else { return nil }
    let span = calendar.dateComponents([.year, .month, .day], from: born, to: now)
    guard let years = span.year, let months = span.month, let days = span.day else { return nil }
    let totalDays = calendar.dateComponents([.day], from: born, to: now).day ?? 0
    // The units, largest first; each is worded alone, so the system cannot rebalance days into weeks.
    var parts: [(NSCalendar.Unit, Int)]
    if totalDays < 28 {
        parts = [(.day, totalDays)]
    } else if years < 1 {
        parts = [(.weekOfMonth, totalDays / 7), (.day, totalDays % 7)]
    } else if years < 2 {
        parts = [(.month, years * 12 + months), (.day, days)]
    } else if years < 18 {
        parts = [(.year, years), (.month, months)]
    } else {
        parts = [(.year, years)]
    }
    // A zero second part is left out ("3 years", not "3 years 0 months").
    parts = parts.enumerated().filter { $0.offset == 0 || $0.element.1 != 0 }.map(\.element)
    let words = parts.compactMap { unit, value -> String? in
        var components = DateComponents()
        switch unit {
        case .year: components.year = value
        case .month: components.month = value
        case .weekOfMonth: components.weekOfMonth = value
        default: components.day = value
        }
        let formatter = DateComponentsFormatter()
        formatter.calendar = calendar
        formatter.unitsStyle = .full
        formatter.allowedUnits = unit
        formatter.zeroFormattingBehavior = .pad
        return formatter.string(from: components)
    }
    guard words.count == parts.count else { return nil }
    return words.joined(separator: " ")
}

/// A clinical JSON number exactly as FHIR gave it: no rounding or normalisation.
public func formatNumber(_ value: String) -> String { value }

private let quantityComparators: Set<String> = ["<", "<=", ">=", ">"]

/// A Quantity: comparator, value, a no-break space, and the unit.
public func formatQuantity(_ quantity: JSON?) -> String? {
    guard let quantity, let value = quantity["value"]?.number else { return nil }
    let rawComparator = quantity["comparator"]?.text
    let comparator = rawComparator.flatMap { quantityComparators.contains($0) ? $0 : nil } ?? ""
    let unit = quantity["unit"]?.text ?? quantity["code"]?.text
    return comparator + formatNumber(value) + (unit.map { "\u{00A0}\($0)" } ?? "")
}

/// A Range: "low–high".
public func formatRange(_ range: JSON?) -> String? {
    let low = formatQuantity(range?["low"])
    let high = formatQuantity(range?["high"])
    switch (low, high) {
    case let (low?, high?): return "\(low)–\(high)"
    case let (low?, nil): return "≥\(low)"
    case let (nil, high?): return "≤\(high)"
    default: return nil
    }
}

/// An XHTML narrative as plain text (spec M-VIEW-6): markup removed, entities
/// decoded, blocks on lines of their own. Nothing in it is run or loaded.
public func plainText(fromXHTML xhtml: String?) -> String? {
    guard var text = xhtml, !text.isEmpty else { return nil }
    let rules: [(String, String)] = [
        ("(?is)<(script|style)\\b.*?</\\1\\s*>", ""),
        ("(?i)<br\\s*/?>", "\n"),
        ("(?i)<li\\b[^>]*>", "\n• "),
        ("(?i)</t[dh]\\s*>", "\t"),
        ("(?i)</?(p|div|tr|table|thead|tbody|ul|ol|h[1-6])\\b[^>]*>", "\n"),
        ("<[^>]*>", ""),
    ]
    for (pattern, replacement) in rules {
        text = text.replacingOccurrences(of: pattern, with: replacement, options: .regularExpression)
    }
    text = decodeEntities(text)
    let lines = text.components(separatedBy: "\n").map {
        $0.replacingOccurrences(of: "[ \\t\\u00A0]+", with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
    }
    let result = lines.filter { !$0.isEmpty }.joined(separator: "\n")
    return result.isEmpty ? nil : result
}

func decodeEntities(_ text: String) -> String {
    guard text.contains("&") else { return text }
    let named = ["amp": "&", "lt": "<", "gt": ">", "quot": "\"", "apos": "'", "nbsp": "\u{00A0}"]
    var result = ""
    var rest = Substring(text)
    while let ampersand = rest.firstIndex(of: "&") {
        result += rest[..<ampersand]
        let after = rest[rest.index(after: ampersand)...]
        if let semicolon = after.prefix(10).firstIndex(of: ";") {
            let name = after[..<semicolon]
            var scalar: String?
            if name.hasPrefix("#x") || name.hasPrefix("#X") {
                scalar = UInt32(name.dropFirst(2), radix: 16).flatMap(Unicode.Scalar.init).map { String($0) }
            } else if name.hasPrefix("#") {
                scalar = UInt32(name.dropFirst()).flatMap(Unicode.Scalar.init).map { String($0) }
            } else {
                scalar = named[String(name)]
            }
            if let scalar {
                result += scalar
                rest = after[after.index(after: semicolon)...]
                continue
            }
        }
        result += "&"
        rest = after
    }
    return result + rest
}
