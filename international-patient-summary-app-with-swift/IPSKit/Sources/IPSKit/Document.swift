import Foundation

/// An IPS document the app has opened: the exact bytes, and readers for what the
/// screens show (spec §3.2, §4.2). Values, not views; the app chooses the words.
public struct Document: Sendable, Identifiable {
    public let id: UUID
    /// The bytes the document was opened from, shared back unchanged (M-SHARE-1).
    public let data: Data
    public let bundle: JSON
    public let composition: JSON
    public let patient: JSON?
    public let sections: [Section]
    let index: BundleIndex

    /// Check `data` (M-CHECK-1, M-CHECK-2) and read it. A summary read back from
    /// the store (M-STORE-3) keeps the ID it was saved with.
    public static func open(_ data: Data, id: UUID = UUID()) -> Result<Document, Refusal> {
        check(data).map { Document(id: id, data: data, bundle: $0) }
    }

    init(id: UUID = UUID(), data: Data, bundle: JSON) {
        self.id = id
        self.data = data
        self.bundle = bundle
        let firstEntry = bundle["entry"]?[0]
        let composition = firstEntry?["resource"] ?? .null
        let compositionFullUrl = firstEntry?["fullUrl"]?.string
        self.composition = composition
        let index = BundleIndex(bundle)
        self.index = index
        let resolve = { (reference: String?) in
            index.resolve(reference, fromFullUrl: compositionFullUrl, fromResource: composition)
        }
        patient = resolve(composition["subject"]?["reference"]?.string).flatMap {
            $0["resourceType"]?.string == "Patient" ? $0 : nil
        }
        sections = Self.sections(of: composition, index: index, compositionFullUrl: compositionFullUrl)
    }

    /// Context-aware FHIR R4 Bundle reference index (M-READ-1).
    struct BundleIndex: Sendable {
        struct IndexedEntry: Sendable {
            // A contained id is unique only within its owning bundle entry.
            struct Location: Hashable, Sendable {
                let position: Int
                var containedID: String?
            }
            let location: Location
            var container: JSON?
            let resource: JSON
            let fullUrl: String?
        }
        let byFullUrl: [String: [IndexedEntry]]
        let byTypeId: [String: [IndexedEntry]]

        init(_ bundle: JSON) {
            var fullMap: [String: [IndexedEntry]] = [:]
            var typeMap: [String: [IndexedEntry]] = [:]
            for (position, entry) in (bundle["entry"]?.items ?? []).enumerated() {
                guard let resource = entry["resource"], resource.isObject else { continue }
                let fullUrl = entry["fullUrl"]?.string
                let record = IndexedEntry(location: .init(position: position), resource: resource, fullUrl: fullUrl)
                if let fullUrl { fullMap[fullUrl, default: []].append(record) }
                let resourceKey: String? =
                    if let type = resource["resourceType"]?.string, let id = resource["id"]?.string {
                        "\(type)/\(id)"
                    } else { nil }
                if let resourceKey { typeMap[resourceKey, default: []].append(record) }
                if let fullUrl, let urlKey = Self.typeId(of: fullUrl), urlKey != resourceKey {
                    typeMap[urlKey, default: []].append(record)
                }
            }
            byFullUrl = fullMap
            byTypeId = typeMap
        }

        func resolveEntry(_ reference: String?, fromFullUrl: String? = nil, fromResource: JSON? = nil, position: Int = 0) -> IndexedEntry? {
            guard let scalars = reference?.unicodeScalars,
                let first = scalars.firstIndex(where: { !$0.properties.isWhitespace }),
                let last = scalars.lastIndex(where: { !$0.properties.isWhitespace })
            else { return nil }
            let reference = String(scalars[first...last])
            if reference.hasPrefix("#"), reference.count > 1 {
                let targetId = String(reference.dropFirst())
                let hits = (fromResource?["contained"]?.items ?? []).filter {
                    $0.isObject && $0["id"]?.string == targetId
                }
                guard hits.count == 1 else { return nil }
                return IndexedEntry(
                    location: .init(position: position, containedID: targetId), container: fromResource,
                    resource: hits[0], fullUrl: fromFullUrl)
            }
            let versionId = Self.versionId(of: reference)
            let unversioned = versionId.map { _ in Self.stripVersion(reference) } ?? reference
            // At each step: one candidate is the answer, several are no answer
            // (never the first), and none lets the next step try.
            let matching = { (list: [IndexedEntry]?) in
                (list ?? []).filter { Self.matchesVersion($0.resource, versionId) }
            }
            let exact = matching(byFullUrl[reference])
            if !exact.isEmpty { return exact.count == 1 ? exact[0] : nil }
            if versionId != nil {
                let history = matching(byFullUrl[unversioned])
                if !history.isEmpty { return history.count == 1 ? history[0] : nil }
            }
            guard let key = Self.typeId(of: reference), unversioned == key || unversioned == "/" + key else { return nil }
            if let base = fromFullUrl.flatMap(Self.baseUrl(of:)) {
                let contextual = matching(byFullUrl["\(base)/\(key)"])
                if !contextual.isEmpty { return contextual.count == 1 ? contextual[0] : nil }
            }
            let candidates = matching(byTypeId[key])
            return candidates.count == 1 ? candidates[0] : nil
        }

        func resolve(_ reference: String?, fromFullUrl: String? = nil, fromResource: JSON? = nil) -> JSON? {
            resolveEntry(reference, fromFullUrl: fromFullUrl, fromResource: fromResource)?.resource
        }

        func resolveEntry(_ reference: String?, from entry: IndexedEntry) -> IndexedEntry? {
            resolveEntry(reference, fromFullUrl: entry.fullUrl, fromResource: entry.container ?? entry.resource,
                         position: entry.location.position)
        }

        /// The `Type/id` a reference or full URL ends in, and its `/_history/` version: a type
        /// name, then a FHIR id (1 to 64 letters, digits, "-" and "."). Every reader uses this rule.
        private static func parts(of ref: String) -> (key: String, version: String?)? {
            var segments = ref.split(separator: "/", omittingEmptySubsequences: false)
            var version: String?
            if segments.count >= 4, segments[segments.count - 2] == "_history", let last = segments.last,
                !last.isEmpty
            {
                version = String(last)
                segments.removeLast(2)
            }
            guard segments.count >= 2 else { return nil }
            let type = segments[segments.count - 2].utf8
            let id = segments[segments.count - 1].utf8
            let isUpper = { (c: UInt8) in (UInt8(ascii: "A")...UInt8(ascii: "Z")).contains(c) }
            let isLetter = { (c: UInt8) in isUpper(c) || (UInt8(ascii: "a")...UInt8(ascii: "z")).contains(c) }
            let isIdCharacter = { (c: UInt8) in
                isLetter(c) || (UInt8(ascii: "0")...UInt8(ascii: "9")).contains(c)
                    || c == UInt8(ascii: "-") || c == UInt8(ascii: ".")
            }
            guard type.count >= 2, type.first.map(isUpper) == true, type.allSatisfy(isLetter),
                (1...64).contains(id.count), id.allSatisfy(isIdCharacter)
            else { return nil }
            return ("\(segments[segments.count - 2])/\(segments[segments.count - 1])", version)
        }

        private static func stripVersion(_ ref: String) -> String {
            guard let version = versionId(of: ref) else { return ref }
            return String(ref.dropLast("/_history/\(version)".count))
        }

        private static func versionId(of ref: String) -> String? { parts(of: ref)?.version }

        private static func typeId(of ref: String) -> String? { parts(of: ref)?.key }

        /// The server a full URL ending in `Type/id` is under; any other full URL has none.
        private static func baseUrl(of fullUrl: String) -> String? {
            let lower = fullUrl.lowercased()
            guard lower.hasPrefix("http://") || lower.hasPrefix("https://"), let key = typeId(of: fullUrl)
            else { return nil }
            let base = String(stripVersion(fullUrl).dropLast(key.count + 1))
            return base.isEmpty ? nil : base
        }

        private static func matchesVersion(_ resource: JSON, _ versionId: String?) -> Bool {
            guard let versionId else { return true }
            return resource["meta"]?["versionId"]?.string == versionId
        }
    }

    /// The resource a reference names within this Bundle.
    public func resolve(_ reference: String?) -> JSON? {
        index.resolve(reference, fromFullUrl: bundle["entry"]?[0]?["fullUrl"]?.string)
    }

    // MARK: Document details (M-VIEW-2)

    public var title: String? { composition["title"]?.text }
    /// The Composition's own status; anything but `final` is shown (M-VIEW-2).
    public var status: String? { composition["status"]?.text }
    public var date: String? { composition["date"]?.text }

    /// Use the resolved author's name when available, then the reference display.
    public var authors: [String] {
        let compositionFullUrl = bundle["entry"]?[0]?["fullUrl"]?.string
        return (composition["author"]?.items ?? []).compactMap { author in
            if let hit = index.resolveEntry(
                author["reference"]?.string, fromFullUrl: compositionFullUrl, fromResource: composition),
                let name = Self.authorName(of: hit, index: index, remainingDepth: 4)
            {
                return name
            }
            return author["display"]?.text
        }
    }

    private static func authorName(
        of entry: BundleIndex.IndexedEntry, index: BundleIndex, remainingDepth: Int
    ) -> String? {
        let resource = entry.resource
        guard remainingDepth > 0 else { return nil }
        switch resource["resourceType"]?.string {
        case "Practitioner", "Patient", "RelatedPerson":
            return formatHumanName(resource["name"])
        case "Organization":
            return resource["name"]?.text
        case "Device":
            return (resource["deviceName"]?.items ?? []).lazy.compactMap { $0["name"]?.text }.first
        case "PractitionerRole":
            for field in ["practitioner", "organization"] {
                let ref = resource[field]
                if let hit = index.resolveEntry(ref?["reference"]?.string, from: entry),
                    let name = authorName(
                        of: hit, index: index, remainingDepth: remainingDepth - 1)
                {
                    return name
                }
                if let display = ref?["display"]?.text { return display }
            }
            return nil
        default:
            return resource["name"]?.text ?? formatHumanName(resource["name"])
        }
    }

    // MARK: Patient (M-VIEW-1)

    public var patientName: String? { formatHumanName(patient?["name"]) }
    public var birthDate: String? { patient?["birthDate"]?.text }
    public var gender: String? { patient?["gender"]?.text }
    /// The date of death as the document writes it (M-VIEW-1).
    public var deceasedDate: String? { patient?["deceasedDateTime"]?.text }
    public var isDeceased: Bool { patient?["deceasedBoolean"]?.bool == true || deceasedDate != nil }

    private var safetySections: [(key: SectionKey, entries: [Entry])] {
        sections.compactMap { section in
            guard let key = section.key, key == .allergies || key == .alerts else { return nil }
            return (key, section.entries)
        }
    }

    /// Entries of Alerts and Allergies that cannot be found: each may be an allergy or an alert (M-VIEW-1).
    public var unresolvedSafetySections: [SectionKey] {
        safetySections.flatMap { key, entries in entries.filter { !$0.resolved }.map { _ in key } }
    }

    /// What those sections list that is neither an allergy nor an alert (M-VIEW-1).
    public var otherSafetyEntries: [(section: SectionKey, entry: Entry)] {
        safetySections.flatMap { key, entries in
            entries.filter { $0.resolved && !$0.isAllergyOrAlert }
                .map { (key, $0) }
        }
    }

    /// Identifiers as (type or system label, value). Matching still uses the original system.
    public var identifiers: [(system: String, value: String)] {
        (patient?["identifier"]?.items ?? []).compactMap { identifier in
            guard let value = identifier["value"]?.text else { return nil }
            let system =
                displayOf(identifier["type"]) ?? identifier["system"]?.text.map(systemLabel) ?? ""
            return (system, value)
        }
    }

    /// Active, unrefuted allergies with criticality high: shown above everything else.
    public var highCriticalityAllergies: [String] {
        highCriticalityEntries.map(\.text)
    }

    /// Keep the original rows so the banner can show each allergy's source.
    public var highCriticalityEntries: [Entry] {
        var entries: [Entry] = []
        for section in sections where section.key == .allergies {
            for entry in section.entries {
                let shown: Bool = entry.resolved && entry.absent == nil && !entry.isInactiveOrRefuted
                if shown && entry.criticality == "high" {
                    entries.append(entry)
                }
            }
        }
        return entries
    }

    /// Whether the allergies section is missing from the Composition.
    public var allergiesMissing: Bool {
        sections.contains { $0.key == .allergies && $0.state == .omitted }
    }

    // MARK: Sections (M-VIEW-3, M-VIEW-5, M-VIEW-6)

    static func sectionCode(of section: JSON) -> (code: String?, isLoincOrBare: Bool) {
        let codings = section["code"]?["coding"]?.items ?? []
        let loinc = codings.filter { $0["system"]?.text == "http://loinc.org" && $0["code"]?.text != nil }
        // The first LOINC code the registry knows names the section (M-READ-3); else the first.
        if let coding = loinc.first(where: { $0["code"]?.text.flatMap(SectionKey.init(code:)) != nil }) ?? loinc.first {
            return (coding["code"]?.text, true)
        }
        if let bare = codings.first(where: { $0["system"]?.text == nil && $0["code"]?.text != nil }) {
            return (bare["code"]?.text, true)
        }
        return (codings.lazy.compactMap { $0["code"]?.text }.first, false)
    }

    static func sections(of composition: JSON, index: BundleIndex, compositionFullUrl: String?) -> [Section] {
        var result: [Section] = (composition["section"]?.items ?? []).map { section in
            let (code, isLoincOrBare) = sectionCode(of: section)
            let entries = (section["entry"]?.items ?? []).map { reference in
                let target = reference["reference"]?.string
                // With the Composition, so that `#id` finds what it contains.
                guard
                    let hit = index.resolveEntry(target, fromFullUrl: compositionFullUrl, fromResource: composition)
                else {
                    return Entry.unresolved
                }
                return Entry(hit, index: index)
            }
            let narrative = plainText(fromXHTML: section["text"]?["div"]?.string)
            let key = isLoincOrBare ? code.flatMap(SectionKey.init(code:)) : nil
            let sectionState = state(
                of: entries, emptyReason: section["emptyReason"], hasNarrative: narrative != nil,
                narrativeIsContent: key?.expectsEntries != true)
            return Section(
                key: key, code: code, title: section["title"]?.text,
                state: sectionState, entries: entries, narrative: narrative,
                emptyReason: emptyReasonWords(section["emptyReason"]))
        }
        for key in SectionKey.required where !result.contains(where: { $0.key == key }) {
            result.append(
                Section(
                    key: key, code: key.code, title: nil, state: .omitted, entries: [], narrative: nil,
                    emptyReason: nil))
        }
        return result
    }
}

/// A section's state, in the web viewer's order (`src/lib/fhir/composition.ts`):
/// any clinical entry makes it known; then entries that do not resolve (so an
/// unresolved allergy is never masked by "none known"); then entries that state
/// an absence; then `emptyReason`; then a narrative that is the section's content
/// (Patient Story, an unknown section); else not recorded.
func state(of entries: [Entry], emptyReason: JSON?, hasNarrative: Bool, narrativeIsContent: Bool)
    -> SectionState
{
    let resolved = entries.filter(\.resolved)
    if resolved.contains(where: { $0.absent == nil }) { return .known }
    if entries.contains(where: { !$0.resolved }) { return .unavailable }
    let absent = Set(resolved.compactMap(\.absent))
    if absent.contains(.noneKnown) { return .noneKnown }
    if absent.contains(.notRecorded) { return .notRecorded }
    if let reason = IPSKit.state(fromEmptyReason: emptyReason) { return reason }
    if hasNarrative, narrativeIsContent { return .known }
    return .notRecorded
}

/// One Composition section as the document has it.
public struct Section: Sendable {
    /// The registry key, or nil for a section this app does not know ("generic").
    public let key: SectionKey?
    public let code: String?
    /// The document's own title for the section; nil when it gives none or the section is omitted.
    public let title: String?
    public let state: SectionState
    public let entries: [Entry]
    /// The narrative as plain text.
    public let narrative: String?
    /// The words of the `emptyReason`, when there is one.
    public let emptyReason: String?
}

private extension JSON {
    /// An object with no member beyond `keys`.
    func hasOnly(_ keys: Set<String>) -> Bool {
        if case .object(let members) = self { members.keys.allSatisfy(keys.contains) } else { false }
    }
}

/// What a detail line is, so the app can label it.
public enum DetailKind: String, Sendable, CaseIterable {
    /// `doNotPerform`, said as the label alone (M-VIEW-4).
    case notToBeGiven, notToBeDone
    case status, verification, type, criticality, reaction, reactionSubstance, dosage
    /// A dosage that cannot be worded in full, said as the label alone.
    case dosageIncomplete
    case onset, abatement, effective, occurrence, recorded
    case value, interpretation, referenceRange, dose, lot, permit, deny, consent
    /// A care plan's activities.
    case activities

    /// Whether the value is a FHIR code the app may put in words ("active").
    public var isCode: Bool { [.status, .verification, .type, .criticality].contains(self) }
}

/// One displayed result part (a report conclusion, direct observation or linked observation).
public struct ResultValue: Sendable, Equatable {
    /// A value, or a labelled component, with its own reference ranges.
    public struct Measure: Sendable, Equatable {
        public let text: String
        public let ranges: [String]
    }

    /// A linked observation's name.
    public let name: String?
    public let measures: [Measure]
    /// A linked observation's status code when it is not `final`.
    public let status: String?
    /// True for a linked observation with no value, components or members to show.
    public let hasNoValue: Bool
    /// True when this individual linked observation carries the `PATAST` security label.
    public let patientAsserted: Bool

    public init(
        name: String? = nil, measures: [Measure], status: String? = nil, hasNoValue: Bool = false,
        patientAsserted: Bool = false
    ) {
        self.name = name
        self.measures = measures
        self.status = status
        self.hasNoValue = hasNoValue
        self.patientAsserted = patientAsserted
    }

    public init(text: String, patientAsserted: Bool = false) {
        self.init(measures: [Measure(text: text, ranges: [])], patientAsserted: patientAsserted)
    }

    /// The document's words alone.
    public var text: String { written(range: { $0 }, status: { $0 }, noValue: "") }

    /// The part with the app's words for a reference range, a status and a missing value.
    public func written(range: (String) -> String, status: (String) -> String, noValue: String) -> String {
        let shown = measures.isEmpty && hasNoValue ? [Measure(text: "", ranges: [])] : measures
        var parts = shown.map { measure in
            let value = measure.text.isEmpty && hasNoValue ? noValue : measure.text
            return ([value] + measure.ranges.map { "(\(range($0)))" }).filter { !$0.isEmpty }.joined(separator: " ")
        }
        if let code = self.status { parts.append(status(code)) }
        let body = parts.filter { !$0.isEmpty }.joined(separator: "; ")
        guard let name else { return body }
        return body.isEmpty ? name : "\(name): \(body)"
    }
}

/// One section entry, read for display (M-VIEW-4).
public struct Entry: Sendable {
    public let resourceType: String?
    /// The main text: the entry's concept, as `displayOf` writes it.
    public let text: String
    /// False when nothing names the entry, so `text` is only its resource type.
    public let isNamed: Bool
    public let details: [(kind: DetailKind, value: String)]
    /// Individual result parts with per-observation patient attribution (M-VIEW-4).
    public let resultValues: [ResultValue]
    /// False when the reference does not resolve within the Bundle (M-READ-1).
    public let resolved: Bool
    /// Missing or wrong-type report and panel links in this row.
    public let unresolvedResults: Int
    public let patientAsserted: Bool
    /// Set when the entry is itself a statement of absence ("no known allergies").
    public let absent: SectionState?
    public let criticality: String?
    public let isInactiveOrRefuted: Bool
    /// An order not to give or not to do something (`doNotPerform`).
    /// What Alerts and Allergies are to list.
    public var isAllergyOrAlert: Bool { resourceType == "AllergyIntolerance" || resourceType == "Flag" }

    /// A care plan's too, when an activity of it says so.
    public var isProhibition: Bool {
        refusesActivity || details.contains { $0.kind == .notToBeGiven || $0.kind == .notToBeDone }
    }
    private let refusesActivity: Bool
    /// The entry's own date as the document writes it (ISO 8601), for "most recent
    /// first" (M-PDF-2): effective, occurrence, performed, onset, timing, or date.
    public let date: String?

    static let unresolved = Entry(
        resourceType: nil, text: "", details: [], resolved: false, absent: nil, criticality: nil)

    init(
        resourceType: String?, text: String, details: [(kind: DetailKind, value: String)],
        resolved: Bool, absent: SectionState?, criticality: String?, isInactiveOrRefuted: Bool = false,
        date: String? = nil, resultValues: [ResultValue] = []
    ) {
        self.date = date
        isNamed = true
        self.resourceType = resourceType
        self.text = text
        self.details = details
        refusesActivity = false
        self.resultValues = resultValues
        self.resolved = resolved
        unresolvedResults = 0
        patientAsserted = false
        self.absent = absent
        self.criticality = criticality
        self.isInactiveOrRefuted = isInactiveOrRefuted
    }

    private static func isPatientAsserted(_ resource: JSON) -> Bool {
        resource["meta"]?["security"]?.items.contains {
            $0["system"]?.string == "http://terminology.hl7.org/CodeSystem/v3-ObservationValue"
                && $0["code"]?.string == "PATAST"
        } == true
    }

    init(_ entry: Document.BundleIndex.IndexedEntry, index: Document.BundleIndex) {
        let r = entry.resource
        func resolve(_ reference: String?) -> JSON? {
            index.resolveEntry(reference, from: entry)?.resource
        }
        let type = r["resourceType"]?.string
        resourceType = type
        resolved = true
        patientAsserted = Self.isPatientAsserted(r)
        criticality = type == "AllergyIntolerance" ? r["criticality"]?.text : nil
        let dated: [JSON?] = [
            r["effectiveDateTime"], r["effectivePeriod"]?["start"], r["effectiveInstant"], r["occurrenceDateTime"],
            r["occurrencePeriod"]?["start"], r["performedDateTime"], r["performedPeriod"]?["start"],
            r["onsetDateTime"],
            r["onsetPeriod"]?["start"], r["timingDateTime"], r["timingPeriod"]?["start"],
            r["date"], r["recordedDate"], r["issued"],
        ]
        // Text that is not a date must not sort as the most recent.
        date = dated.lazy.compactMap { $0?.text }.first { FHIRDate(String($0.prefix { $0 != "T" })) != nil }

        let concept: JSON?
        switch type {
        case "MedicationStatement", "MedicationRequest":
            let direct = r["medicationCodeableConcept"]
            if displayOf(direct) != nil {
                concept = direct
            } else {
                let target = resolve(r["medicationReference"]?["reference"]?.string)
                concept = target?["resourceType"]?.string == "Medication" ? target?["code"] : nil
            }
        case "Immunization": concept = r["vaccineCode"]
        case "DeviceUseStatement":
            let target = resolve(r["device"]?["reference"]?.string)
            concept = target?["resourceType"]?.string == "Device" ? target?["type"] : nil
        case "Device": concept = r["type"]
        case "ImmunizationRecommendation": concept = nil
        case "Consent": concept = displayOfAny(r["category"]) == nil ? r["scope"] : nil
        default: concept = r["code"]
        }
        let clinicalCode: String?
        let verificationCode: String?
        switch type {
        case "AllergyIntolerance":
            clinicalCode = fhirStatusCode(r["clinicalStatus"], system: allergyClinicalSystem)
            verificationCode = fhirStatusCode(r["verificationStatus"], system: allergyVerificationSystem)
        case "Condition":
            clinicalCode = fhirStatusCode(r["clinicalStatus"], system: conditionClinicalSystem)
            verificationCode = fhirStatusCode(r["verificationStatus"], system: conditionVerificationSystem)
        default:
            clinicalCode = nil
            verificationCode = nil
        }
        let inactiveOrRefuted =
            verificationCode == "refuted" || verificationCode == "entered-in-error"
            || clinicalCode == "inactive" || clinicalCode == "resolved"
            || r["status"]?.text == "entered-in-error"
        self.isInactiveOrRefuted = inactiveOrRefuted
        switch type {
        case "AllergyIntolerance", "Condition", "Procedure", "MedicationStatement", "MedicationRequest",
             "Immunization", "Device", "DeviceUseStatement":
            absent = inactiveOrRefuted ? nil : absentState(ofConcept: concept)
        default:
            absent = nil
        }
        // With no code, the substance a reaction names.
        let substance =
            type == "AllergyIntolerance"
            ? (r["reaction"]?.items ?? []).lazy.compactMap { displayOf($0["substance"]) }.first : nil
        // In steps: one long chain takes older Swift compilers too long to type-check.
        let coded: String? = displayOf(concept) ?? substance
        let referenced: String? =
            r["medicationReference"]?["display"]?.text ?? r["device"]?["display"]?.text
        let titled: String? = r["title"]?.text ?? r["description"]?.text
        let forecast = type == "ImmunizationRecommendation" ? Self.forecasts(r) : nil
        let name: String? = forecast ?? coded ?? referenced ?? titled ?? displayOfAny(r["category"])
        text = name ?? type ?? "?"
        isNamed = name != nil

        var details: [(kind: DetailKind, value: String)] = []
        func add(_ kind: DetailKind, _ value: String?) {
            if let value, !value.isEmpty { details.append((kind, value)) }
        }
        if r["doNotPerform"]?.bool == true {
            let isMedicine = type == "MedicationRequest" || type == "MedicationStatement"
            details.append((isMedicine ? .notToBeGiven : .notToBeDone, ""))
        }
        add(.status, clinicalCode ?? displayOf(r["clinicalStatus"]) ?? r["status"]?.text)
        add(.verification, verificationCode ?? displayOf(r["verificationStatus"]))
        add(.criticality, criticality)
        if type == "AllergyIntolerance" { add(.type, r["type"]?.text) }
        var substances: [String] = []
        let severities = Set((r["reaction"]?.items ?? []).map { $0["severity"]?.text })
        for reaction in r["reaction"]?.items ?? [] {
            let manifestations = (reaction["manifestation"]?.items ?? []).compactMap(displayOf)
            let words = manifestations.isEmpty ? nil : manifestations.joined(separator: ", ")
            let severity = reaction["severity"]?.text.map { AppWords.token("severity", $0) }
            add(.reaction, [words, severity.map { "(\($0))" }].compactMap { $0 }.joined(separator: " "))
            // The substance, unless it is what already names the allergy, with what it caused.
            if let substance = displayOf(reaction["substance"]), substance.lowercased() != text.lowercased() {
                let caused = words ?? (severities.count > 1 ? severity : nil)
                substances.append(caused.map { "\(substance) (\($0))" } ?? substance)
            }
        }
        add(.reactionSubstance, substances.isEmpty ? nil : substances.joined(separator: "; "))
        // Each dosage on its own line, so parts of two are never mixed (M-VIEW-4).
        for dosage in r["dosage"]?.items ?? r["dosageInstruction"]?.items ?? [] {
            let (words, complete) = Self.words(ofDosage: dosage)
            add(.dosage, words)
            if !complete { details.append((.dosageIncomplete, "")) }
        }
        let activities = type == "CarePlan" ? Self.activities(entry, index: index) : (words: nil, refuses: false)
        add(.activities, activities.words)
        refusesActivity = activities.refuses
        add(.onset, Self.timing(r, "onset"))
        add(.abatement, Self.timing(r, "abatement"))
        let effective = formatFHIRDate(r["effectiveDateTime"]?.text) ?? Self.periodText(r["effectivePeriod"])
            ?? formatFHIRDate(r["effectiveInstant"]?.text)
        add(.effective, effective ?? formatFHIRDate(r["timingDateTime"]?.text) ?? Self.periodText(r["timingPeriod"]))
        let occurrence = formatFHIRDate(r["occurrenceDateTime"]?.text) ?? Self.periodText(r["occurrencePeriod"])
        let performed = formatFHIRDate(r["performedDateTime"]?.text) ?? Self.periodText(r["performedPeriod"])
        add(.occurrence, occurrence ?? performed ?? r["occurrenceString"]?.text ?? r["performedString"]?.text)
        // With none of those, the date it was written, as a vaccine forecast has.
        if !details.contains(where: { [.onset, .effective, .occurrence].contains($0.kind) }) {
            add(.effective, formatFHIRDate(r["date"]?.text ?? r["recordedDate"]?.text ?? r["issued"]?.text))
        }
        let results = Self.results(entry, index: index)
        unresolvedResults = results.unresolved
        resultValues = results.values
        add(.value, results.text)
        add(.interpretation, Self.interpretations(r))
        for range in r["referenceRange"]?.items ?? [] {
            add(.referenceRange, range["text"]?.text ?? formatRange(range))
        }
        if type == "Consent", let root = r["provision"] {
            details.append(contentsOf: Self.provisions(root))
        }
        add(.dose, r["protocolApplied"]?[0]?["doseNumberPositiveInt"]?.number.map(formatNumber))
        add(.lot, r["lotNumber"]?.text)
        self.details = details
    }

    /// The value of the first detail of `kind`.
    public func detail(_ kind: DetailKind) -> String? { details.first { $0.kind == kind }?.value }

    /// The author's `text` and then any different `patientInstruction`; else the parts that need no words of the
    /// app's own, false when something is left out.
    private static func words(ofDosage dosage: JSON) -> (words: String?, complete: Bool) {
        let instruction = dosage["patientInstruction"]?.text
        // The instruction for the patient follows the text when it says something else.
        if let text = dosage["text"]?.text {
            return ([text, instruction == text ? nil : instruction].compactMap { $0 }.joined(separator: ", "), true)
        }
        var complete = dosage.hasOnly([
            "id", "sequence", "doseAndRate", "route", "site", "method", "timing", "additionalInstruction",
            "patientInstruction", "asNeededBoolean", "asNeededCodeableConcept",
        ])
        var parts: [String] = []
        func add(_ node: JSON?, _ words: String?) {
            guard node != nil else { return }
            if let words { parts.append(words) } else { complete = false }
        }
        // One of these that is not a list cannot be shown.
        for key in ["doseAndRate", "additionalInstruction"] {
            if let node = dosage[key] { if case .array = node {} else { complete = false } }
        }
        let amounts = dosage["doseAndRate"]?.items ?? []
        if let amount = amounts.first {
            if amounts.count > 1 || !amount.hasOnly(["type", "doseQuantity", "doseRange"]) { complete = false }
            add(amount["doseQuantity"], formatQuantity(amount["doseQuantity"]))
            add(amount["doseRange"], formatRange(amount["doseRange"]))
        }
        add(dosage["route"], displayOf(dosage["route"]))
        // How often, when in the day, and whether as needed, as the web viewer words them.
        let timing = dosage["timing"]
        if let timing, !timing.hasOnly(["id", "code", "repeat"]) { complete = false }
        let repeating = timing?["repeat"]
        if let repeating, !repeating.hasOnly(["id", "frequency", "period", "periodUnit", "when"]) { complete = false }
        let timingCode = displayOf(timing?["code"])
        add(timing?["code"], timingCode)
        // A timing code already says how often.
        let often = ["frequency", "period", "periodUnit"].contains { repeating?[$0] != nil }
        if timingCode == nil, often {
            let nonzero = { (value: JSON?) in value?.number.flatMap { Double($0) == 0 ? nil : $0 } }
            // With no frequency it is once in the period.
            let count = repeating?["frequency"] == nil ? "1" : nonzero(repeating?["frequency"])
            if let count, let period = nonzero(repeating?["period"]), let unit = repeating?["periodUnit"]?.text {
                parts.append(AppWords.token("frequency", count, period, unit))
            } else {
                complete = false
            }
        }
        let when = (repeating?["when"]?.items ?? []).compactMap(\.text)
        add(repeating?["when"], when.isEmpty ? nil : when.joined(separator: ", "))
        let reason = displayOf(dosage["asNeededCodeableConcept"])
        if dosage["asNeededCodeableConcept"] != nil, reason == nil { complete = false }
        if let flag = dosage["asNeededBoolean"], flag.bool == nil { complete = false }
        if let reason {
            parts.append("\(AppWords.token("asNeeded")) (\(reason))")
        } else if dosage["asNeededBoolean"]?.bool == true {
            parts.append(AppWords.token("asNeeded"))
        }
        for key in ["site", "method"] { add(dosage[key], displayOf(dosage[key])) }
        for instruction in dosage["additionalInstruction"]?.items ?? [] { add(instruction, displayOf(instruction)) }
        add(dosage["patientInstruction"], instruction)
        return (parts.isEmpty ? nil : parts.joined(separator: ", "), complete)
    }

    /// A care plan's activities, each with its status; a refused one says so first. One that
    /// cannot be named is counted (M-VIEW-4).
    private static func activities(_ plan: Document.BundleIndex.IndexedEntry, index: Document.BundleIndex)
        -> (words: String?, refuses: Bool)
    {
        var lines: [String] = []
        var unread = 0
        var refuses = false
        for activity in plan.resource["activity"]?.items ?? [] {
            let detail = activity["detail"]
            let reference = activity["reference"]
            let hit = detail == nil ? index.resolveEntry(reference?["reference"]?.string, from: plan) : nil
            let target = detail ?? hit?.resource
            // What a reference points to but cannot be found may itself be a refusal.
            let lost = target == nil && reference != nil
            let medication = index.resolveEntry(
                target?["medicationReference"]?["reference"]?.string, from: hit ?? plan)?.resource
            let inline = target?["medicationCodeableConcept"]
            let medicine = displayOf(inline) != nil ? inline
                : medication?["resourceType"]?.string == "Medication" ? medication?["code"] : nil
            let name =
                displayOf(target?["code"]) ?? displayOf(medicine) ?? target?["description"]?.text
                ?? displayOf(target?["productCodeableConcept"]) ?? target?["productReference"]?["display"]?.text
                ?? reference?["display"]?.text
            let refused = target?["doNotPerform"]?.bool == true
            guard name != nil || refused else {
                unread += 1
                continue
            }
            refuses = refuses || refused
            var line = name ?? AppWords.token("notStated")
            if refused {
                let isMedicine =
                    target?["productCodeableConcept"] != nil || target?["productReference"] != nil
                    || target?["kind"]?.string == "MedicationRequest"
                    || target?["resourceType"]?.string == "MedicationRequest"
                line = AppWords.token(isMedicine ? "doNotGive" : "doNotDo") + ": " + line
            }
            if let status = target?["status"]?.text { line += " (\(AppWords.token("status", status)))" }
            if lost { line += " (\(AppWords.token("partNotRead")))" }
            lines.append(line)
        }
        if unread > 0 { lines.append(AppWords.token("activitiesNotShown", String(unread))) }
        return (lines.isEmpty ? nil : lines.joined(separator: "; "), refuses)
    }

    private static func forecasts(_ resource: JSON) -> String? {
        let rows = (resource["recommendation"]?.items ?? []).compactMap { rec -> String? in
            let names = (rec["vaccineCode"]?.items ?? []).compactMap(displayOf)
            let vaccine = names.isEmpty ? displayOf(rec["targetDisease"]) : names.joined(separator: ", ")
            let parts = [vaccine, displayOf(rec["forecastStatus"])].compactMap { $0 }
            return parts.isEmpty ? nil : parts.joined(separator: " — ")
        }
        return rows.isEmpty ? nil : rows.joined(separator: "; ")
    }

    /// Number nested exceptions in source order. Never inherit a parent's decision.
    private static func provisions(_ root: JSON) -> [(kind: DetailKind, value: String)] {
        var lines: [(kind: DetailKind, value: String)] = []
        var pending = [(root, (root["provision"]?.items ?? []).isEmpty ? "" : "1")]
        while let (node, path) = pending.popLast() {
            let decision = node["type"]?.text
            let kind: DetailKind = switch decision {
            case "permit": .permit
            case "deny": .deny
            default: .consent
            }
            var scope: [String] = []
            if kind == .consent, let decision { scope.append(decision) }
            let concepts = (node["action"]?.items ?? []) + (node["code"]?.items ?? [])
            scope += concepts.compactMap(displayOf)
            if let period = periodText(node["period"]) { scope.append(period) }
            if decision != nil || !scope.isEmpty {
                let words = [path, scope.joined(separator: ", ")].filter { !$0.isEmpty }.joined(separator: " ")
                lines.append((kind, words))
            }
            for (i, child) in (node["provision"]?.items ?? []).enumerated().reversed() {
                pending.append((child, "\(path).\(i + 1)"))
            }
        }
        return lines
    }

    private static func interpretations(_ node: JSON) -> String? {
        let labels = (node["interpretation"]?.items ?? []).compactMap { concept -> String? in
            // A code with no words of the document's own is put in the app's words.
            let worded = concept["text"]?.text != nil
                || concept["coding"]?.items.contains { $0["display"]?.text != nil } == true
            let system = "http://terminology.hl7.org/CodeSystem/v3-ObservationInterpretation"
            if !worded, let code = fhirStatusCode(concept, system: system), AppWords.interpretations[code] != nil {
                return AppWords.token("interpretation", code)
            }
            return displayOf(concept)
        }
        return labels.isEmpty ? nil : labels.joined(separator: "; ")
    }

    /// Keep the row in Composition order and expand its results in reference order.
    /// Visiting bundle positions once stops cycles even when a reference changes form.
    private static func results(_ root: Document.BundleIndex.IndexedEntry, index: Document.BundleIndex)
        -> (text: String?, values: [ResultValue], unresolved: Int)
    {
        var unresolved = 0
        var pending = [(root, false)]
        var visited = Set<Document.BundleIndex.IndexedEntry.Location>()
        var parts: [ResultValue] = []
        if root.resource["resourceType"]?.string == "DiagnosticReport",
            let conclusion = root.resource["conclusion"]?.text ?? displayOfAny(root.resource["conclusionCode"])
        {
            parts.append(ResultValue(text: conclusion, patientAsserted: false))
        }
        while let (entry, linked) = pending.popLast() {
            if !visited.insert(entry.location).inserted { continue }
            let node = entry.resource
            var measures: [ResultValue.Measure] = []
            let own = [observationValue(of: node), linked ? interpretations(node) : nil].compactMap { $0 }
            // A linked result carries its own ranges; the row's own are a detail of their own.
            let ownRanges = linked ? ranges(of: node) : []
            if !own.isEmpty || !ownRanges.isEmpty {
                measures.append(.init(text: own.joined(separator: " "), ranges: ownRanges))
            }
            var hasComponent = false
            for component in node["component"]?.items ?? [] {
                let parts = [observationValue(of: component), interpretations(component)].compactMap { $0 }
                let label = displayOf(component["code"])
                // A named component with no value is still named (M-VIEW-4).
                guard !parts.isEmpty || label != nil else { continue }
                hasComponent = true
                let value = parts.isEmpty ? AppWords.token("noValue") : parts.joined(separator: " ")
                measures.append(.init(text: label.map { "\($0): \(value)" } ?? value, ranges: ranges(of: component)))
            }
            let status = linked ? node["status"]?.text.flatMap { $0 == "final" ? nil : $0 } : nil
            // A named result without a value is still named (M-VIEW-4).
            let hasNoValue =
                linked && own.isEmpty && !hasComponent && (node["hasMember"]?.items ?? []).isEmpty
            if !measures.isEmpty || status != nil || hasNoValue {
                let name = linked ? displayOf(node["code"]) ?? (hasNoValue ? "Observation" : nil) : nil
                parts.append(ResultValue(
                    name: name, measures: measures, status: status, hasNoValue: hasNoValue,
                    patientAsserted: linked && isPatientAsserted(node)))
            }
            let field: String
            switch node["resourceType"]?.string {
            case "Observation": field = "hasMember"
            case "DiagnosticReport": field = "result"
            default: continue
            }
            for ref in (node[field]?.items ?? []).reversed() {
                if let hit = index.resolveEntry(ref["reference"]?.string, from: entry),
                    hit.resource["resourceType"]?.string == "Observation"
                {
                    pending.append((hit, true))
                } else {
                    unresolved += 1
                }
            }
        }
        return (parts.isEmpty ? nil : parts.map(\.text).joined(separator: "; "), parts, unresolved)
    }

    private static func ranges(of node: JSON) -> [String] {
        (node["referenceRange"]?.items ?? []).compactMap { $0["text"]?.text ?? formatRange($0) }
    }

    private static func timing(_ resource: JSON, _ key: String) -> String? {
        if let date = resource[key + "DateTime"]?.text {
            return date.contains("T") ? date : formatFHIRDate(date) ?? date
        }
        return periodText(resource[key + "Period"])
            ?? formatQuantity(resource[key + "Age"])
            ?? formatRange(resource[key + "Range"])
            ?? resource[key + "String"]?.text
    }

    private static func periodText(_ period: JSON?) -> String? {
        let start = period?["start"]?.text
        let end = period?["end"]?.text
        guard start != nil || end != nil else { return nil }
        return "\(start ?? "…") – \(end ?? "…")"
    }

    private static func observationValue(of node: JSON) -> String? {
        if let q = formatQuantity(node["valueQuantity"]) { return q }
        if let s = node["valueString"]?.text { return s }
        if let c = displayOf(node["valueCodeableConcept"]) { return c }
        if let b = node["valueBoolean"]?.bool { return b ? "true" : "false" }
        if let i = node["valueInteger"]?.number { return formatNumber(i) }
        if let range = node["valueRange"].flatMap(formatRange) { return range }
        if let ratio = node["valueRatio"] {
            let num = formatQuantity(ratio["numerator"])
            let den = formatQuantity(ratio["denominator"])
            if let num, let den { return "\(num) / \(den)" }
        }
        if let date = node["valueDateTime"]?.text { return date }
        if let time = node["valueTime"]?.text { return time }
        if let period = periodText(node["valuePeriod"]) { return period }
        return displayOf(node["dataAbsentReason"])
    }
}
