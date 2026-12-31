// The encrypted store (spec M-STORE-1..5): every open summary's exact bytes,
// and an index of their order, ids and relationships, each in its own file,
// each encrypted with AES-256-GCM under one key. Plain Kotlin, java.* and
// javax.crypto only, so it runs in JVM tests with a plain AES key; the app
// gives it a key in the Android Keystore (KeystoreKeys.kt).
//
// Layout, under dir (the app uses noBackupFilesDir/store/):
//   index.bin            the index, JSON before encryption
//   summaries/<id>.bin   one summary's exact bytes
// Each file is: one format byte (1), the 12-byte nonce the cipher chose, then
// the ciphertext and its 16-byte tag. The additional authenticated data names
// the file's role ("index", or "summary/<id>"), so files cannot be swapped.
// Every write goes to a temporary file first and is then renamed over the old.
// Nothing here logs.
package io.github.internationalpatientsummary.app

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.file.AtomicMoveNotSupportedException
import java.nio.file.Files
import java.nio.file.StandardCopyOption
import java.security.GeneralSecurityException
import java.security.ProviderException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** The store's one key. */
interface KeyProvider {
    /** The key, made when there is none. */
    fun key(): SecretKey

    /** Delete the key; the next [key] makes a new one. */
    fun delete()
}

/** What the index holds: summaries newest first, each with its person's relationship, and the next id. */
data class StoreIndex(val nextId: Long, val entries: List<Entry>) {
    data class Entry(val id: Long, val relationship: Relationship)

    companion object {
        val EMPTY = StoreIndex(1, emptyList())
    }
}

/** What a load found: the summaries that opened, in index order, and the index they came from. */
class Loaded<T>(val index: StoreIndex, val items: List<T>)

/** The saved files exist but cannot be read just now; they must be left alone. */
class StoreUnavailable(cause: Throwable? = null) : IOException(cause)

/** The disk seam used by the view model's failure-and-retry tests. */
interface SummaryDisk {
    fun <T : Any> load(open: (Long, ByteArray) -> T?): Loaded<T>
    fun save(index: StoreIndex, added: Map<Long, ByteArray> = emptyMap(), removed: Collection<Long> = emptyList())
    fun clear()
}

/** Confirmed ciphertext format mismatch (distinct from transient key/provider errors). */
private class CorruptFormatException : IOException("format")

/** Confirmed permanent key invalidation (distinct from transient Keystore/HAL errors). */
class KeyInvalidatedException(cause: Throwable? = null) : GeneralSecurityException(cause)

class EncryptedStore(private val dir: File, private val keys: KeyProvider) : SummaryDisk {
    private val summaries = File(dir, "summaries")

    /** The summaries whose files this store has read or written: any other file is a leftover. */
    private val known = mutableSetOf<Long>()
    private val indexFile = File(dir, "index.bin")

    /** Test seams for a temporary read failure, a failed write, or a failed clear. */
    internal var beforeRead: (File) -> Unit = {}
    internal var beforeWrite: (File) -> Unit = {}
    internal var listSummaries: (File) -> Array<File>? = { it.listFiles() }
    internal var deleteSummary: (File) -> Boolean = { it.delete() }
    internal var deleteTree: (File) -> Boolean = { it.deleteRecursively() }
    internal var atomicMove: (java.nio.file.Path, java.nio.file.Path) -> Unit = { from, to ->
        Files.move(from, to, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE)
    }

    /**
     * Read the store (M-STORE-1, M-STORE-3). [open] turns a summary's id and
     * bytes into a summary, checking it again; it returns null, or throws, to
     * refuse it. A summary that cannot be decrypted or is refused is left out
     * and its file deleted, and the index is rewritten without it.
     * A missing or replaced key, an index that cannot be authenticated, or an
     * index that is not an index is confirmed damage: the store and key are
     * deleted. A key or file that cannot be accessed just now is not damage:
     * [StoreUnavailable] is thrown and no file is changed (M-STORE-5).
     */
    override fun <T : Any> load(open: (Long, ByteArray) -> T?): Loaded<T> {
        File(dir, "index.tmp").delete()
        summaries.listFiles { file -> file.name.endsWith(".tmp") }?.forEach { it.delete() }
        if (!indexFile.exists()) {
            // Nothing saved, or only summary files whose index never got written.
            summaries.deleteRecursively()
            return Loaded(StoreIndex.EMPTY, emptyList())
        }
        val key = try {
            keys.key()
        } catch (_: KeyInvalidatedException) {
            wipe()
            return Loaded(StoreIndex.EMPTY, emptyList())
        } catch (error: Exception) {
            throw StoreUnavailable(error)
        }
        val sealed = try {
            beforeRead(indexFile)
            indexFile.readBytes()
        } catch (error: IOException) {
            throw StoreUnavailable(error)
        } catch (error: SecurityException) {
            throw StoreUnavailable(error)
        }
        val plain = try {
            decrypt(key, sealed, INDEX_AAD)
        } catch (_: AEADBadTagException) {
            null
        } catch (_: CorruptFormatException) {
            null
        } catch (error: GeneralSecurityException) {
            if (error is KeyInvalidatedException || error.cause is KeyInvalidatedException) null else throw StoreUnavailable(error)
        } catch (error: ProviderException) {
            throw StoreUnavailable(error)
        }
        val index = try {
            plain?.let(::parseIndex)
        } catch (_: RuntimeException) {
            // It authenticated under this key, but is not an index.
            null
        }
        if (index == null) {
            wipe()
            return Loaded(StoreIndex.EMPTY, emptyList())
        }
        val kept = ArrayList<StoreIndex.Entry>()
        val items = ArrayList<T>()
        val damaged = ArrayList<File>()
        for (entry in index.entries) {
            val item = read(entry.id)?.let { bytes ->
                try {
                    open(entry.id, bytes)
                } catch (_: Exception) {
                    null
                }
            }
            if (item == null) {
                damaged.add(fileOf(entry.id))
            } else {
                kept.add(entry)
                items.add(item)
            }
        }
        // Only remove damaged or orphaned files after every read completed without StoreUnavailable.
        damaged.forEach { it.delete() }
        val listed = kept.map { fileOf(it.id).name }.toSet()
        summaries.listFiles()?.filter { it.name !in listed }?.forEach { it.delete() }
        known.clear()
        kept.mapTo(known) { it.id }
        val result = index.copy(entries = kept)
        // If this write fails, the next load drops the same entries again.
        if (kept.size != index.entries.size) runCatching { saveIndex(result) }
        return Loaded(result, items)
    }

    /**
     * Save a change (M-STORE-1, M-STORE-4): write any not-yet-written summaries' files,
     * write the index, then delete removed ones'. Throws when it cannot write; what
     * was written before still loads.
     */
    override fun save(index: StoreIndex, added: Map<Long, ByteArray>, removed: Collection<Long>) {
        if (added.isNotEmpty()) {
            summaries.mkdirs()
            // A file of the same name that this store did not write holds some other summary.
            val missing = added.filter { (id, bytes) -> !holds(id, bytes) }
            if (missing.isNotEmpty()) {
                val key = keys.key()
                missing.forEach { (id, bytes) ->
                    write(fileOf(id), encrypt(key, bytes, summaryAad(id)))
                    known.add(id)
                }
            }
        }
        saveIndex(index)
        known.retainAll(index.entries.map { it.id }.toSet())
        // Only remove files after the new index is durable. Retry can therefore
        // always write the complete current state after any earlier failure.
        val kept = index.entries.map { fileOf(it.id).name }.toSet()
        if (Files.notExists(summaries.toPath())) return
        val files = listSummaries(summaries) ?: throw IOException("Cannot list summary files")
        val obsolete = files.filterTo(mutableSetOf()) { it.name !in kept }
        removed.mapTo(obsolete, ::fileOf)
        for (file in obsolete) {
            if (!deleteSummary(file) && !Files.notExists(file.toPath())) {
                throw IOException("Cannot remove summary file")
            }
        }
    }

    /** Delete every file and the key (M-PRIV-3, M-STORE-4); the next save makes a new key. */
    override fun clear() {
        known.clear()
        val filesCleared = !dir.exists() || deleteTree(dir)
        val keyFailure = runCatching { keys.delete() }.exceptionOrNull()
        if (!filesCleared || dir.exists() || keyFailure != null) {
            throw IOException("Store erasure failed", keyFailure)
        }
    }

    private fun wipe() {
        deleteTree(dir)
        // Already gone, or the Keystore cannot be reached: the files are gone either way.
        runCatching { keys.delete() }
    }

    private fun saveIndex(index: StoreIndex) {
        dir.mkdirs()
        write(indexFile, encrypt(keys.key(), indexJson(index).toByteArray(Charsets.UTF_8), INDEX_AAD))
    }

    private fun read(id: Long): ByteArray? {
        val file = fileOf(id)
        if (!file.exists()) return null
        val key = try {
            keys.key()
        } catch (error: Exception) {
            throw StoreUnavailable(error)
        }
        val sealed = try {
            beforeRead(file)
            file.readBytes()
        } catch (error: IOException) {
            throw StoreUnavailable(error)
        } catch (error: SecurityException) {
            throw StoreUnavailable(error)
        }
        return try {
            decrypt(key, sealed, summaryAad(id))
        } catch (_: AEADBadTagException) {
            null
        } catch (_: CorruptFormatException) {
            null
        } catch (error: GeneralSecurityException) {
            throw StoreUnavailable(error)
        } catch (error: ProviderException) {
            throw StoreUnavailable(error)
        }
    }

    /** Whether [id]'s file is there and holds [bytes]; a file this store has not seen is read to find out. */
    private fun holds(id: Long, bytes: ByteArray): Boolean {
        val file = fileOf(id)
        if (!file.exists()) return false
        if (id in known) return true
        val same = runCatching { decrypt(keys.key(), file.readBytes(), summaryAad(id)).contentEquals(bytes) }.getOrDefault(false)
        if (same) known.add(id)
        return same
    }

    private fun fileOf(id: Long) = File(summaries, "$id.bin")

    private fun write(file: File, bytes: ByteArray) {
        beforeWrite(file)
        val temporary = File(file.parentFile, file.nameWithoutExtension + ".tmp")
        FileOutputStream(temporary).use { out ->
            out.write(bytes)
            out.fd.sync()
        }
        try {
            atomicMove(temporary.toPath(), file.toPath())
        } catch (_: AtomicMoveNotSupportedException) {
            Files.move(temporary.toPath(), file.toPath(), StandardCopyOption.REPLACE_EXISTING)
        }
    }

    companion object {
        private const val FORMAT: Byte = 1
        private const val NONCE_BYTES = 12
        private const val TAG_BITS = 128
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private val INDEX_AAD = "ips-store/1/index".toByteArray(Charsets.UTF_8)

        private fun summaryAad(id: Long) = "ips-store/1/summary/$id".toByteArray(Charsets.UTF_8)

        /** Encrypt with a nonce the cipher chooses, fresh each time (the Keystore key requires it). */
        internal fun encrypt(key: SecretKey, plain: ByteArray, aad: ByteArray): ByteArray {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            cipher.updateAAD(aad)
            val sealed = cipher.doFinal(plain)
            val nonce = cipher.iv
            if (nonce.size != NONCE_BYTES) throw GeneralSecurityException("nonce")
            return byteArrayOf(FORMAT) + nonce + sealed
        }

        internal fun decrypt(key: SecretKey, file: ByteArray, aad: ByteArray): ByteArray {
            if (file.size < 1 + NONCE_BYTES + TAG_BITS / 8 || file[0] != FORMAT) throw CorruptFormatException()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, file, 1, NONCE_BYTES))
            cipher.updateAAD(aad)
            return cipher.doFinal(file, 1 + NONCE_BYTES, file.size - 1 - NONCE_BYTES)
        }

        internal fun indexJson(index: StoreIndex): String = JsonObject(
            mapOf(
                "version" to JsonPrimitive(1),
                "nextId" to JsonPrimitive(index.nextId),
                "summaries" to JsonArray(
                    index.entries.map {
                        JsonObject(mapOf("id" to JsonPrimitive(it.id), "relationship" to JsonPrimitive(it.relationship.name)))
                    },
                ),
            ),
        ).toString()

        /** Throws (a serialization or argument exception) when it is not an index. */
        internal fun parseIndex(bytes: ByteArray): StoreIndex {
            val root = Json.parseToJsonElement(String(bytes, Charsets.UTF_8)).jsonObject
            require(root["version"]?.jsonPrimitive?.long == 1L)
            val entries = root.getValue("summaries").jsonArray.map { element ->
                val entry = element.jsonObject
                val name = entry["relationship"]?.jsonPrimitive?.content
                StoreIndex.Entry(
                    entry.getValue("id").jsonPrimitive.long,
                    Relationship.entries.firstOrNull { it.name == name } ?: Relationship.NONE,
                )
            }
            require(entries.map { it.id }.toSet().size == entries.size)
            val nextId = maxOf(root.getValue("nextId").jsonPrimitive.long, (entries.maxOfOrNull { it.id } ?: 0) + 1)
            return StoreIndex(nextId, entries)
        }
    }
}
