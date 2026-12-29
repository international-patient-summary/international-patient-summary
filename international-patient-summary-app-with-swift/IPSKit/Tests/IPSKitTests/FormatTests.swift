import Foundation
import Testing

@testable import IPSKit

/// M-VIEW-5, M-VIEW-6, M-VIEW-7, and the writing of dates, ages and quantities.
@Suite struct FormatTests {
    static func json(_ text: String) -> JSON { try! JSON.parse(Data(text.utf8)) }

    @Test func displayPrefersDisplayThenTextThenSystemAndCode() {
        #expect(
            displayOf(Self.json(#"{"coding":[{"code":"1","display":"One"}],"text":"Uno"}"#)) == "One")
        #expect(displayOf(Self.json(#"{"coding":[{"code":"1"}],"text":"Uno"}"#)) == "Uno")
        #expect(
            displayOf(Self.json(#"{"coding":[{"system":"http://snomed.info/sct","code":"1"}]}"#))
                == "SNOMED CT|1")
        #expect(displayOf(Self.json(#"{"coding":[{"code":"1"}]}"#)) == "1")
        #expect(displayOf(Self.json("{}")) == nil)
    }

    @Test func statusesAreCodes() {
        let clinical = Self.json(
            #"{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/condition-clinical","code":"active"}]}"#)
        #expect(statusCode(clinical) == "active")
        #expect(statusCode(Self.json(#"{"text":"Active"}"#)) == "Active")
        #expect(statusCode(nil) == nil)
    }

    @Test func systemLabels() {
        #expect(systemLabel("http://loinc.org") == "LOINC")
        #expect(systemLabel("https://fhir.nhs.uk/Id/nhs-number") == "NHS number")
        #expect(systemLabel("urn:example") == "urn:example")
    }

    @Test func names() {
        #expect(formatHumanName(Self.json(#"[{"given":["Martha"],"family":"DeLarosa"}]"#)) == "Martha DeLarosa")
        #expect(
            formatHumanName(Self.json(#"[{"use":"old","text":"A"},{"use":"official","text":"B"}]"#)) == "B")
        #expect(formatHumanName(Self.json("[]")) == nil)
    }

    @Test func firstReadableNameInThePreferredCategory() {
        #expect(formatHumanName(Self.json(#"[{"use":"official","text":" "},{"use":"official","text":"山田 太郎"},{"use":"usual","text":"Taro"}]"#)) == "山田 太郎")
        #expect(formatHumanName(Self.json(#"[{"use":"old","text":"Former"},{"family":"الحسن"},{"text":"Later"}]"#)) == "الحسن")
        #expect(formatHumanName(Self.json(#"[{"use":"official","prefix":["Dr"],"given":[" "],"suffix":["III"]},{"use":"maiden","family":"Former"}]"#)) == "Former")
    }

    @Test func datesWriteTheMonthAsText() {
        let locale = Locale(identifier: "en_GB")
        #expect(formatFHIRDate("2017-12-11T14:30:00+01:00", locale: locale) == "11 December 2017")
        #expect(formatFHIRDate("2017-12", locale: locale) == "December 2017")
        #expect(formatFHIRDate("2017", locale: locale) == "2017")
        #expect(formatFHIRDate("someday", locale: locale) == "someday", "an invalid source value is not invented")
        #expect(formatFHIRDate("2023-02-31", locale: locale) == "2023-02-31")
        #expect(formatFHIRDate("2017-12-", locale: locale) == "2017-12-")
        #expect(formatFHIRDate("2017-12-11", locale: Locale(identifier: "en_US")) == "December 11, 2017")
    }

    @Test func shorterMonthsDoNotAdvanceTheBirthday() {
        let locale = Locale(identifier: "en_GB")
        let first = ISO8601DateFormatter().date(from: "2026-02-28T12:00:00Z")!
        let second = ISO8601DateFormatter().date(from: "2024-02-29T12:00:00Z")!
        #expect(ageText(birthDate: "2008-02-29", today: first, locale: locale) == "17 years 11 months")
        #expect(ageText(birthDate: "2022-03-31", today: second, locale: locale) == "22 months 29 days")
    }

    @Test func ages() {
        let today = ISO8601DateFormatter().date(from: "2026-11-16T12:00:00Z")!
        let locale = Locale(identifier: "en_GB")
        #expect(ageText(birthDate: "2026-11-06", today: today, locale: locale) == "10 days")
        #expect(ageText(birthDate: "2026-10-12", today: today, locale: locale) == "5 weeks")
        #expect(ageText(birthDate: "2025-05-16", today: today, locale: locale) == "18 months")
        #expect(ageText(birthDate: "2020-08-16", today: today, locale: locale) == "6 years 3 months")
        #expect(ageText(birthDate: "1972-05-01", today: today, locale: locale) == "54 years")
        #expect(ageText(birthDate: "1972-05", today: today, locale: locale) == nil)
        #expect(ageText(birthDate: "2027-01-01", today: today, locale: locale) == nil)
    }

    @Test func quantities() {
        #expect(formatQuantity(Self.json(#"{"value":120,"unit":"mm[Hg]"}"#)) == "120\u{00A0}mm[Hg]")
        #expect(formatQuantity(Self.json(#"{"value":1.5,"comparator":"<","code":"mg"}"#)) == "<1.5\u{00A0}mg")
        #expect(formatQuantity(Self.json(#"{"value":5.0,"unit":"mg"}"#)) == "5.0\u{00A0}mg")
        #expect(
            formatQuantity(Self.json(#"{"value":0.12345678901234567890,"unit":"mmol/L"}"#))
                == "0.12345678901234567890\u{00A0}mmol/L")
        #expect(formatQuantity(Self.json(#"{"value":1.2300e-7}"#)) == "1.2300e-7")
        #expect(formatQuantity(Self.json(#"{"unit":"mg"}"#)) == nil)
        #expect(formatRange(Self.json(#"{"low":{"value":4},"high":{"value":10,"unit":"%"}}"#)) == "4–10\u{00A0}%")
    }

    /// The same cases as the Android app's `FormatTest`.
    @Test func narrativeIsReadAsTheOtherAppReadsIt() {
        let cases: [(String, String)] = [
            (
                "<div>Allergies<p>Penicillin</p>Rash<h3>Notes</h3>None</div>",
                "Allergies\nPenicillin\nRash\nNotes\nNone"
            ),
            (
                "<table><caption>Results</caption><tr><th>Test</th><th>Value</th></tr><tr><td>Potassium</td><td>4.00 mmol/L</td></tr></table>",
                "Results\nTest | Value\nPotassium | 4.00 mmol/L"
            ),
            (
                "<dl><dt>Dose</dt><dd>5.0 mg</dd></dl><blockquote>Take with food</blockquote>",
                "Dose\n5.0 mg\nTake with food"
            ),
            (
                "<ul><li>Rash</li><li></li><li><p>Hives</p></li></ul>",
                "• Rash\n• Hives"
            ),
            (
                "a<!-- <p>hidden</p> -->b",
                "ab"
            ),
            (
                "<a title=\"x > y\" href='z'>shown</a>",
                "shown"
            ),
            (
                "<style>p { color: red }</style><SCRIPT>if (a < b) alert(1)</SCRIPT>text",
                "text"
            ),
            (
                "Sodium <5 mmol/L and > 3 &lt;b&gt;",
                "Sodium <5 mmol/L and > 3 <b>"
            ),
            (
                "&eacute;&alpha;&mu;&nbsp;&le;&#8805;&#x1F600;&apos;",
                "éαμ ≤≥😀'"
            ),
            (
                "a &unknown; b & c &#0; &#xD800;",
                "a &unknown; b & c &#0; &#xD800;"
            ),
            (
                "<pre>one\n two</pre>x\n  y",
                "one\ntwo\nx y"
            ),
            (
                "open <b never closed",
                "open <b never closed"
            ),
        ]
        for (xhtml, text) in cases { #expect(plainText(fromXHTML: xhtml) == text) }
        // Broken markup costs no more than its length.
        let broken = String(repeating: "<b '", count: 100_000)
        #expect(plainText(fromXHTML: broken)?.hasPrefix("<b '") == true)
    }

    @Test func unclosedNarrativeMarkersPreserveFollowingText() {
        let broken = String(repeating: "<script><STYLE><!--", count: 10_000)
        #expect(plainText(fromXHTML: broken + "<p>4.00</p>") == "4.00")
        let mixed = "<script>A<style>hidden</STYLE>B<!--hidden-->C<style>hidden</style>D"
        #expect(plainText(fromXHTML: mixed) == "ABCD")
    }

    @Test func narrativeBecomesPlainText() {
        let xhtml = """
            <div xmlns="http://www.w3.org/1999/xhtml"><p>Penicillin &amp; <b>amoxicillin</b></p>\
            <script>alert(1)</script><ul><li>Rash</li><li>Fever&#160;&#x2014; high</li></ul></div>
            """
        #expect(plainText(fromXHTML: xhtml) == "Penicillin & amoxicillin\n• Rash\n• Fever — high")
        #expect(plainText(fromXHTML: "<div/>") == nil)
        #expect(plainText(fromXHTML: "a &unknown; b") == "a &unknown; b")
    }

    @Test func absentStates() {
        #expect(state(fromEmptyReason: Self.json(#"{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"nilknown"}]}"#)) == .noneKnown)
        #expect(state(fromEmptyReason: Self.json(#"{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"notasked"}]}"#)) == .notRecorded)
        #expect(state(fromEmptyReason: Self.json(#"{"coding":[{"system":"http://terminology.hl7.org/CodeSystem/list-empty-reason","code":"withheld"}]}"#)) == .unavailable)
        #expect(state(fromEmptyReason: Self.json(#"{"text":"?"}"#)) == .unavailable)
        let ips = absentUnknownSystem
        #expect(absentState(ofConcept: Self.json(#"{"coding":[{"system":"\#(ips)","code":"no-known-allergies"}]}"#)) == .noneKnown)
        #expect(absentState(ofConcept: Self.json(#"{"coding":[{"system":"\#(ips)","code":"no-allergy-info"}]}"#)) == .notRecorded)
        #expect(absentState(ofConcept: Self.json(#"{"coding":[{"system":"http://snomed.info/sct","code":"716186003"}]}"#)) == .noneKnown)
        #expect(absentState(ofConcept: Self.json(#"{"coding":[{"system":"http://snomed.info/sct","code":"1"}]}"#)) == nil)
    }
}
