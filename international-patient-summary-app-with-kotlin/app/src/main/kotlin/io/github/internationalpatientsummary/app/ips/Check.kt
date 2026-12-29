// The structural IPS check (spec M-CHECK-1, M-CHECK-2). It mirrors the
// service's S-API-2 (international-patient-summary-service-with-axum
// src/ips.rs), the web viewer's checkIps, and the iOS app: change all of them
// together, in the same order, with the same codes and pointers.
package io.github.internationalpatientsummary.app.ips

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.charset.CharacterCodingException

/** Unicode White_Space, as in the service's subject check and list projection. */
internal fun String.trimReference(): String = trim {
    it == '\u0085' || (it.isWhitespace() && it !in '\u001c'..'\u001f')
}

/** Why a document was refused: a stable code and a JSON pointer, never its content. */
enum class Refusal(val code: String, val pointer: String) {
    TOO_LARGE("too_large", "#"),
    NOT_JSON("not_json", "#"),
    NOT_A_BUNDLE("not_a_bundle", "#/resourceType"),
    NOT_A_DOCUMENT("not_a_document", "#/type"),
    NO_COMPOSITION("no_composition", "#/entry/0/resource/resourceType"),
    NOT_A_PATIENT_SUMMARY("not_a_patient_summary", "#/entry/0/resource/type"),
    NO_SUBJECT("no_subject", "#/entry/0/resource/subject/reference"),
}

/** A refusal as an exception, for callers that read and check in one go. */
class RefusedException(val refusal: Refusal) : Exception(refusal.code)

object IpsCheck {
    /** 10 MiB: the service's and the web viewer's limit (M-CHECK-2). */
    const val MAX_BYTES: Int = 10 * 1024 * 1024

    /** The LOINC code of the Composition type "Patient summary Document". */
    const val IPS_LOINC_CODE = "60591-5"
    const val LOINC_SYSTEM = "http://loinc.org"

    /** The UTF-8 byte-order mark some editors write at the start of a file. */
    private val UTF8_BOM = byteArrayOf(0xEF.toByte(), 0xBB.toByte(), 0xBF.toByte())

    /** The first structural refusal that applies, in S-API-2 order, or null when it passes. */
    fun check(bundle: JsonElement): Refusal? {
        if (bundle !is JsonObject || bundle.string("resourceType") != "Bundle") return Refusal.NOT_A_BUNDLE
        if (bundle.string("type") != "document") return Refusal.NOT_A_DOCUMENT
        val composition = bundle.list("entry").firstOrNull().obj("resource")
        if (composition == null || composition.string("resourceType") != "Composition") {
            return Refusal.NO_COMPOSITION
        }
        val isIps = composition.obj("type").list("coding").any {
            it.string("system") == LOINC_SYSTEM && it.string("code") == IPS_LOINC_CODE
        }
        if (!isIps) return Refusal.NOT_A_PATIENT_SUMMARY
        val reference = composition.obj("subject").string("reference")
        if (reference?.trimReference().isNullOrEmpty()) return Refusal.NO_SUBJECT
        return null
    }

    /**
     * Parse and check a document's bytes. Size is checked before parsing.
     *
     * @throws RefusedException with the first refusal that applies.
     */
    fun parse(bytes: ByteArray): JsonObject = parse(bytes, restoring = false)

    /** Only for documents authenticated by the store, including imports from earlier releases. */
    internal fun parseSaved(bytes: ByteArray): JsonObject = parse(bytes, restoring = true)

    private fun parse(bytes: ByteArray, restoring: Boolean): JsonObject {
        if (bytes.size > MAX_BYTES) throw RefusedException(Refusal.TOO_LARGE)
        val element = try {
            val start = if (bytes.size >= 3 && bytes.copyOfRange(0, 3).contentEquals(UTF8_BOM)) 3 else 0
            // A decoder of its own reports invalid UTF-8; String() would replace it.
            val text = Charsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes, start, bytes.size - start)).toString()
            if (!restoring && !validInput(text)) throw RefusedException(Refusal.NOT_JSON)
            Json.parseToJsonElement(text).also { if (!isStrict(it)) throw RefusedException(Refusal.NOT_JSON) }
        } catch (_: CharacterCodingException) {
            throw RefusedException(Refusal.NOT_JSON)
        } catch (_: IllegalArgumentException) {
            // SerializationException is an IllegalArgumentException.
            throw RefusedException(Refusal.NOT_JSON)
        }
        check(element)?.let { throw RefusedException(it) }
        return element as JsonObject
    }

    // Check the source before decoding collapses duplicate keys or materializes a deep tree.
    // UTF-8 decoding already validated literal characters. Only escapes can be lone surrogates.
    private fun validInput(text: String): Boolean {
        var quoted = false
        var depth = 0
        var i = 0
        while (i < text.length) {
            val c = text[i++]
            if (c < ' ' && (quoted || c != '\t' && c != '\n' && c != '\r')) return false
            when {
                c == '"' -> quoted = !quoted
                quoted && c == '\\' -> {
                    val escape = text.getOrNull(i++) ?: return false
                    if (escape < ' ') return false
                    if (escape != 'u') continue
                    val unit = hexUnit(text, i) ?: return false
                    i += 4
                    if (unit.isLowSurrogate()) return false
                    if (unit.isHighSurrogate()) {
                        if (!text.startsWith("\\u", i) || hexUnit(text, i + 2)?.isLowSurrogate() != true) return false
                        i += 6
                    }
                }
                !quoted && (c == '{' || c == '[') -> if (++depth > 127) return false
                !quoted && (c == '}' || c == ']') -> depth--
            }
        }
        // The JSON parser still checks the grammar, closing delimiters and other escapes.
        return true
    }

    private fun hexUnit(text: String, start: Int): Char? =
        if (start + 4 > text.length) null else text.substring(start, start + 4).toIntOrNull(16)?.toChar()

    private val BARE_TOKEN = Regex("""true|false|null|-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?""")

    /**
     * The parser takes any bare word (`4d`, `NaN`, `0x1p3`) as a value; JSON has only
     * numbers, true, false and null.
     */
    private fun isStrict(root: JsonElement): Boolean {
        val waiting = ArrayDeque(listOf(root))
        while (waiting.isNotEmpty()) {
            when (val element = waiting.removeLast()) {
                is JsonObject -> waiting.addAll(element.values)
                is JsonArray -> waiting.addAll(element)
                is JsonPrimitive -> if (!element.isString && !BARE_TOKEN.matches(element.content)) return false
            }
        }
        return true
    }

    /**
     * Read at most [MAX_BYTES] from a stream, so an oversized file is refused
     * without being held in memory.
     *
     * @throws RefusedException with [Refusal.TOO_LARGE] when the stream holds more.
     */
    fun readCapped(input: InputStream): ByteArray {
        // InputStream.readNBytes needs API 33; minSdk is 29.
        val out = java.io.ByteArrayOutputStream()
        val buffer = ByteArray(64 * 1024)
        while (true) {
            val remaining = MAX_BYTES - out.size()
            val read = input.read(buffer, 0, minOf(buffer.size, remaining + 1))
            if (read < 0) break
            if (read > remaining) throw RefusedException(Refusal.TOO_LARGE)
            out.write(buffer, 0, read)
        }
        return out.toByteArray()
    }
}
