import Foundation

/// An XHTML narrative as plain text (spec M-VIEW-6): markup removed, entities
/// decoded, one line per block, "• " before a list item, cells joined by " | ".
/// Nothing in it is run or loaded. The Android app's `Narrative.kt` follows the
/// same rules.
public func plainText(fromXHTML xhtml: String?) -> String? {
    guard let xhtml, !xhtml.isEmpty else { return nil }
    var scanner = NarrativeScanner(xhtml)
    let lines = scanner.text().split(separator: "\n").map { line in
        line.split(separator: NarrativeScanner.cell).map { $0.trimmingCharacters(in: .whitespaces) }
            .filter { !$0.isEmpty }.joined(separator: " | ")
    }
    let result = lines.filter { !$0.isEmpty && $0 != "•" }.joined(separator: "\n")
    return result.isEmpty ? nil : result
}

/// One pass over the markup, so a long or broken document costs no more than its length.
private struct NarrativeScanner {
    /// Marks the end of a table cell until its row is joined; never in the text itself.
    static let cell: Character = "\0"
    private static let longestEntity = 10
    /// Elements that start and end on lines of their own.
    private static let blocks: Set<String> = [
        "blockquote", "br", "caption", "dd", "div", "dl", "dt", "h1", "h2", "h3", "h4", "h5", "h6", "hr",
        "ol", "p", "pre", "table", "tbody", "tfoot", "thead", "tr", "ul",
    ]

    private let source: [Unicode.Scalar]
    private var out = String.UnicodeScalarView()
    private var at = 0
    private var preformatted = 0
    private var tagsLeft = true

    init(_ text: String) { source = Array(text.unicodeScalars) }

    mutating func text() -> String {
        while at < source.count {
            switch source[at] {
            case "<": markup()
            case "&": entity()
            default:
                add(source[at])
                at += 1
            }
        }
        return String(out)
    }

    /// White space is one space, as a browser shows it, but for the lines of a `<pre>`.
    private mutating func add(_ scalar: Unicode.Scalar) {
        if scalar == "\n", preformatted > 0 {
            out.append(scalar)
        } else if scalar.properties.isWhitespace || scalar == "\0" {
            if let last = out.last, last != " " { out.append(" ") }
        } else {
            out.append(scalar)
        }
    }

    /// Whether `text`, in lowercase ASCII, is at `index`, in either case.
    private func has(_ text: [Unicode.Scalar], at index: Int) -> Bool {
        guard index + text.count <= source.count else { return false }
        return text.indices.allSatisfy { offset in
            let found = source[index + offset]
            return found == text[offset] || (Self.isLetter(found) && found.value | 0x20 == text[offset].value)
        }
    }

    // Searches only move forward. Once a closing marker is absent, no later opener can find it.
    private var missingClosers: Set<String> = []

    private mutating func find(_ text: String, from index: Int) -> Int? {
        guard !missingClosers.contains(text) else { return nil }
        let wanted = Array(text.unicodeScalars)
        if let match = (index..<source.count).first(where: { has(wanted, at: $0) }) {
            return match
        }
        missingClosers.insert(text)
        return nil
    }

    private static func isLetter(_ scalar: Unicode.Scalar) -> Bool {
        ("a"..."z").contains(scalar) || ("A"..."Z").contains(scalar)
    }

    private mutating func markup() {
        if has(["<", "!", "-", "-"], at: at) {
            at = find("-->", from: at + 4).map { $0 + 3 } ?? at + 4
            return
        }
        let closing = at + 1 < source.count && source[at + 1] == "/"
        let start = closing ? at + 2 : at + 1
        let opens =
            start < source.count && (Self.isLetter(source[start]) || source[start] == "!" || source[start] == "?")
        // "<5 mg/L" is text, and so is a tag that never ends.
        guard opens, let end = tagEnd(from: start) else {
            add("<")
            at += 1
            return
        }
        var letters = String.UnicodeScalarView()
        for scalar in source[start..<end] {
            guard Self.isLetter(scalar) || ("0"..."9").contains(scalar) else { break }
            letters.append(scalar)
        }
        let name = String(letters).lowercased()
        read(name, closing: closing)
        at = end + 1
        // What a script or style holds is not text.
        if !closing, source[end - 1] != "/", name == "script" || name == "style",
            let close = find("</\(name)", from: at)
        {
            at = close
        }
    }

    /// The ">" that ends the tag, not one inside a quoted attribute; nil when there is none.
    private mutating func tagEnd(from start: Int) -> Int? {
        guard tagsLeft else { return nil }
        var quote: Unicode.Scalar?
        for index in start..<source.count {
            let scalar = source[index]
            if let open = quote {
                if scalar == open { quote = nil }
            } else if scalar == "\"" || scalar == "'" {
                quote = scalar
            } else if scalar == ">" {
                return index
            }
        }
        let end = source[start...].firstIndex(of: ">")
        tagsLeft = end != nil
        return end
    }

    private mutating func read(_ name: String, closing: Bool) {
        if Self.blocks.contains(name) {
            // A paragraph that opens a list item stays beside its bullet.
            if closing || !out.suffix(2).elementsEqual("• ".unicodeScalars) { out.append("\n") }
        } else if name == "li" {
            out.append(contentsOf: (closing ? "\n" : "\n• ").unicodeScalars)
        } else if closing, name == "td" || name == "th" {
            out.append("\0")
        }
        if name == "pre" { preformatted = max(0, preformatted + (closing ? -1 : 1)) }
    }

    private mutating func entity() {
        let limit = min(at + 1 + Self.longestEntity, source.count - 1)
        guard at + 2 <= limit, let end = (at + 2...limit).first(where: { source[$0] == ";" }),
            let scalar = Self.decode(source[at + 1..<end])
        else {
            add("&")
            at += 1
            return
        }
        add(scalar)
        at = end + 1
    }

    private static func decode(_ letters: ArraySlice<Unicode.Scalar>) -> Unicode.Scalar? {
        var view = String.UnicodeScalarView()
        view.append(contentsOf: letters)
        let name = String(view)
        let value: UInt32? =
            if name.hasPrefix("#x") || name.hasPrefix("#X") {
                UInt32(name.dropFirst(2), radix: 16)
            } else if name.hasPrefix("#") {
                UInt32(name.dropFirst())
            } else {
                named[name]
            }
        return value.flatMap { $0 == 0 ? nil : Unicode.Scalar($0) }
    }

    /// HTML's named entities, which FHIR allows in a narrative: name, then code point.
    private static let named: [String: UInt32] = {
        let words = """
            quot 34 amp 38 lt 60 gt 62 nbsp 160 iexcl 161 cent 162 pound 163 curren 164 yen 165 brvbar 166 sect 167 uml
            168 copy 169 ordf 170 laquo 171 not 172 shy 173 reg 174 macr 175 deg 176 plusmn 177 sup2 178 sup3 179 acute
            180 micro 181 para 182 middot 183 cedil 184 sup1 185 ordm 186 raquo 187 frac14 188 frac12 189 frac34 190
            iquest 191 Agrave 192 Aacute 193 Acirc 194 Atilde 195 Auml 196 Aring 197 AElig 198 Ccedil 199 Egrave 200
            Eacute 201 Ecirc 202 Euml 203 Igrave 204 Iacute 205 Icirc 206 Iuml 207 ETH 208 Ntilde 209 Ograve 210 Oacute
            211 Ocirc 212 Otilde 213 Ouml 214 times 215 Oslash 216 Ugrave 217 Uacute 218 Ucirc 219 Uuml 220 Yacute 221
            THORN 222 szlig 223 agrave 224 aacute 225 acirc 226 atilde 227 auml 228 aring 229 aelig 230 ccedil 231 egrave
            232 eacute 233 ecirc 234 euml 235 igrave 236 iacute 237 icirc 238 iuml 239 eth 240 ntilde 241 ograve 242
            oacute 243 ocirc 244 otilde 245 ouml 246 divide 247 oslash 248 ugrave 249 uacute 250 ucirc 251 uuml 252 yacute
            253 thorn 254 yuml 255 OElig 338 oelig 339 Scaron 352 scaron 353 Yuml 376 fnof 402 circ 710 tilde 732 Alpha
            913 Beta 914 Gamma 915 Delta 916 Epsilon 917 Zeta 918 Eta 919 Theta 920 Iota 921 Kappa 922 Lambda 923 Mu 924
            Nu 925 Xi 926 Omicron 927 Pi 928 Rho 929 Sigma 931 Tau 932 Upsilon 933 Phi 934 Chi 935 Psi 936 Omega 937 alpha
            945 beta 946 gamma 947 delta 948 epsilon 949 zeta 950 eta 951 theta 952 iota 953 kappa 954 lambda 955 mu 956
            nu 957 xi 958 omicron 959 pi 960 rho 961 sigmaf 962 sigma 963 tau 964 upsilon 965 phi 966 chi 967 psi 968
            omega 969 thetasym 977 upsih 978 piv 982 ensp 8194 emsp 8195 thinsp 8201 zwnj 8204 zwj 8205 lrm 8206 rlm 8207
            ndash 8211 mdash 8212 lsquo 8216 rsquo 8217 sbquo 8218 ldquo 8220 rdquo 8221 bdquo 8222 dagger 8224 Dagger
            8225 bull 8226 hellip 8230 permil 8240 prime 8242 Prime 8243 lsaquo 8249 rsaquo 8250 oline 8254 frasl 8260
            euro 8364 image 8465 weierp 8472 real 8476 trade 8482 alefsym 8501 larr 8592 uarr 8593 rarr 8594 darr 8595
            harr 8596 crarr 8629 lArr 8656 uArr 8657 rArr 8658 dArr 8659 hArr 8660 forall 8704 part 8706 exist 8707 empty
            8709 nabla 8711 isin 8712 notin 8713 ni 8715 prod 8719 sum 8721 minus 8722 lowast 8727 radic 8730 prop 8733
            infin 8734 ang 8736 and 8743 or 8744 cap 8745 cup 8746 int 8747 there4 8756 sim 8764 cong 8773 asymp 8776 ne
            8800 equiv 8801 le 8804 ge 8805 sub 8834 sup 8835 nsub 8836 sube 8838 supe 8839 oplus 8853 otimes 8855 perp
            8869 sdot 8901 lceil 8968 rceil 8969 lfloor 8970 rfloor 8971 lang 9001 rang 9002 loz 9674 spades 9824 clubs
            9827 hearts 9829 diams 9830 apos 39
            """.split(whereSeparator: \.isWhitespace)
        return Dictionary(
            uniqueKeysWithValues: stride(from: 0, to: words.count, by: 2).compactMap { index in
                UInt32(words[index + 1]).map { (String(words[index]), $0) }
            })
    }()
}
