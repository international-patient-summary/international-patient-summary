import CryptoKit
import Foundation
import Synchronization
import Testing

@testable import IPSKit

/// A key in memory, standing in for the Keychain.
final class MemoryKeys: StoreKeys {
    private let key = Mutex<SymmetricKey?>(nil)
    private let locked = Mutex(false)
    let deletions = Mutex(0)

    func existing() throws -> SymmetricKey? {
        if locked.withLock({ $0 }) { throw CocoaError(.fileReadNoPermission) }
        return key.withLock { $0 }
    }

    func create() throws -> SymmetricKey {
        let new = SymmetricKey(size: .bits256)
        key.withLock { $0 = new }
        return new
    }

    func delete() throws {
        if failDelete.withLock({ $0 }) { throw CocoaError(.fileWriteNoPermission) }
        key.withLock { $0 = nil }
        deletions.withLock { $0 += 1 }
    }

    private let failDelete = Mutex(false)
    func setFailDelete(_ value: Bool) { failDelete.withLock { $0 = value } }
    func lock(_ value: Bool) { locked.withLock { $0 = value } }
    func replace() { key.withLock { $0 = SymmetricKey(size: .bits256) } }
}

/// M-STORE-1..5: the encrypted on-device store.
@Suite struct EncryptedStoreTests {
    let directory = FileManager.default.temporaryDirectory.appending(path: "store-\(UUID().uuidString)")
    let keys = MemoryKeys()

    func store() -> EncryptedStore { EncryptedStore(directory: directory, keys: keys) }

    /// The five examples, newest first, as the list holds them after Load examples.
    func examples() throws -> [Document] {
        try [
            "IPS-examples-Bundle-01", "bundle-ips-all-sections", "IPS-examples-Bundle-with-immunization",
            "bundle-no-info-required-sections", "bundle-minimal",
        ].map(DocumentTests.open)
    }

    func files() -> [URL] {
        (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? []
    }

    @Test func previouslySavedDepthSurvivesRestart() throws {
        let original = CheckTests.data(CheckTests.minimal())
        let nested = String(repeating: "[", count: 127) + "4.00" + String(repeating: "]", count: 127)
        let bytes = Data("{\"extra\":\(nested),".utf8) + original.dropFirst()
        guard case .failure(.notJSON) = Document.open(bytes) else {
            Issue.record("A fresh import must respect the service depth limit")
            return
        }
        let bundle = try check(bytes, restoring: true).get()
        let saved = Document(data: bytes, bundle: bundle)
        try store().save([saved], relationships: [saved.id: .parent])
        let restored = store().load()
        #expect(restored.documents.map(\.data) == [bytes])
        #expect(restored.relationships[saved.id] == .parent)
    }

    @Test func whatIsSavedComesBackAfterARestart() throws {
        let documents = try examples()
        try store().save(documents, relationships: [documents[0].id: .parent, documents[3].id: .me])
        // A new store, as after the app closes or the phone restarts.
        let (loaded, relationships) = store().load()
        #expect(loaded.map(\.id) == documents.map(\.id), "same summaries, same order, same IDs")
        #expect(loaded.map(\.data) == documents.map(\.data), "the exact bytes")
        #expect(relationships == [documents[0].id: .parent, documents[3].id: .me])
        #expect(files().count == 6, "five summaries and the index")
    }

    @Test func backupExclusionSurvivesClearingAndReimporting() throws {
        let document = try DocumentTests.open("bundle-minimal")
        let saved = store()
        defer { try? saved.clear() }
        for _ in 0..<2 {
            try saved.save([document], relationships: [:])
            let url = URL(fileURLWithPath: directory.path(percentEncoded: false))
            #expect(try url.resourceValues(forKeys: [.isExcludedFromBackupKey]).isExcludedFromBackup == true)
            #expect(saved.load().documents.map(\.id) == [document.id])
            try saved.clear()
        }
    }

    @Test func nothingIsReadableOnDisk() throws {
        try store().save(try examples(), relationships: [:])
        for url in files() {
            let bytes = try Data(contentsOf: url)
            #expect(bytes.range(of: Data("DeLarosa".utf8)) == nil, "\(url.lastPathComponent)")
            #expect(bytes.range(of: Data("resourceType".utf8)) == nil)
            #expect(bytes.range(of: Data("parent".utf8)) == nil)
        }
    }

    @Test func theSameBytesSealTwiceDiffer() throws {
        let document = try examples()[0]
        try store().save([document], relationships: [:])
        let url = directory.appending(path: EncryptedStore.summaryName(document.id))
        let first = try Data(contentsOf: url)
        try FileManager.default.removeItem(at: url)
        try store().save([document], relationships: [:])
        let second = try Data(contentsOf: url)
        #expect(first != second, "the same key, a fresh nonce")
        #expect(first.prefix(12) != second.prefix(12))
    }

    @Test func aDamagedSummaryIsLeftOutAndDeleted() throws {
        let documents = try examples()
        try store().save(documents, relationships: [:])
        let damaged = directory.appending(path: EncryptedStore.summaryName(documents[1].id))
        var bytes = try Data(contentsOf: damaged)
        bytes[bytes.count / 2] ^= 0xFF
        try bytes.write(to: damaged)
        let (loaded, _) = store().load()
        #expect(loaded.map(\.id) == documents.enumerated().filter { $0.offset != 1 }.map(\.element.id))
        #expect(!FileManager.default.fileExists(atPath: damaged.path(percentEncoded: false)))
        #expect(store().load().documents.count == 4, "the index was rewritten")
    }

    @Test func oneSummaryCannotStandInForAnother() throws {
        let documents = try Array(examples().prefix(2))
        try store().save(documents, relationships: [:])
        let a = directory.appending(path: EncryptedStore.summaryName(documents[0].id))
        let b = directory.appending(path: EncryptedStore.summaryName(documents[1].id))
        try FileManager.default.removeItem(at: a)
        try FileManager.default.copyItem(at: b, to: a)
        #expect(store().load().documents.map(\.id) == [documents[1].id])
    }

    @Test func aDamagedIndexOrAnotherKeyStartsEmpty() throws {
        try store().save(try examples(), relationships: [:])
        keys.replace()
        #expect(store().load().documents.isEmpty)
        #expect(files().isEmpty, "the store is deleted")
    }

    @Test func withoutTheKeyTheStoreIsDeleted() throws {
        try store().save(try examples(), relationships: [:])
        try keys.delete()
        #expect(store().load().documents.isEmpty)
        #expect(files().isEmpty)
    }

    @Test func aKeyThatCannotBeReadNowLeavesTheStoreAlone() throws {
        let documents = try examples()
        try store().save(documents, relationships: [:])
        keys.lock(true)
        let locked = store()
        #expect(locked.load().documents.isEmpty)
        #expect(throws: StoreUnavailable.self) { try locked.save([], relationships: [:]) }
        #expect(files().count == 6, "nothing deleted or written while locked")
        keys.lock(false)
        #expect(store().load().documents.count == 5)
    }

    @Test func aFileThatCannotBeReadNowLeavesTheStoreAlone() throws {
        let documents = try examples()
        try store().save(documents, relationships: [:])
        let before = try Dictionary(uniqueKeysWithValues: files().map { ($0.lastPathComponent, try Data(contentsOf: $0)) })
        let unavailable = store()
        unavailable.readFile = { url in
            if url.lastPathComponent == EncryptedStore.summaryName(documents[1].id) {
                throw CocoaError(.fileReadNoPermission)
            }
            return try Data(contentsOf: url)
        }

        #expect(unavailable.load().documents.isEmpty)
        #expect(!unavailable.isWritable)
        let after = try Dictionary(uniqueKeysWithValues: files().map { ($0.lastPathComponent, try Data(contentsOf: $0)) })
        #expect(after == before)
        #expect(store().load().documents.map(\.id) == documents.map(\.id))
    }

    @Test func aFailedSummaryWriteRetriesTheExactDocumentsAfterRestart() throws {
        let documents = try Array(examples().prefix(2))
        let saved = store()
        try saved.save([documents[0]], relationships: [:])
        var fail = true
        saved.writeFile = { data, url, options in
            if fail, url.lastPathComponent == EncryptedStore.summaryName(documents[1].id) {
                fail = false
                throw CocoaError(.fileWriteOutOfSpace)
            }
            try data.write(to: url, options: options)
        }

        #expect(throws: CocoaError.self) {
            try saved.save(documents, relationships: [documents[1].id: .parent])
        }
        #expect(store().load().documents.map(\.id) == [documents[0].id], "the old index remains durable")

        try saved.save(documents, relationships: [documents[1].id: .parent])
        let restarted = store().load()
        #expect(restarted.documents.map(\.data) == documents.map(\.data))
        #expect(restarted.relationships == [documents[1].id: .parent])
    }

    @Test func aFailedIndexWriteRetriesTheExactRelationshipAfterRestart() throws {
        let documents = try Array(examples().prefix(2))
        let saved = store()
        try saved.save(documents, relationships: [:])
        var fail = true
        saved.writeFile = { data, url, options in
            if fail, url.lastPathComponent == EncryptedStore.indexName {
                fail = false
                throw CocoaError(.fileWriteOutOfSpace)
            }
            try data.write(to: url, options: options)
        }

        #expect(throws: CocoaError.self) {
            try saved.save(documents, relationships: [documents[0].id: .caredFor])
        }
        #expect(store().load().relationships.isEmpty)

        try saved.save(documents, relationships: [documents[0].id: .caredFor])
        #expect(store().load().relationships == [documents[0].id: .caredFor])
    }

    @Test func failedFileRemovalIsRetriedAfterTheIndexWasSaved() throws {
        let documents = Array(try examples().prefix(2))
        let saved = store()
        try saved.save(documents, relationships: [:])
        saved.removeItem = { _ in throw CocoaError(.fileWriteNoPermission) }
        #expect(throws: CocoaError.self) { try saved.save([documents[1]], relationships: [:]) }
        #expect(files().count == 3)
        try store().save([documents[1]], relationships: [:])
        #expect(files().count == 2)
        #expect(store().load().documents.map(\.id) == [documents[1].id])
    }

    @Test func deletingASummaryDeletesItsFile() throws {
        let documents = try examples()
        try store().save(documents, relationships: [:])
        try store().save(Array(documents.dropFirst(2)), relationships: [:])
        #expect(files().count == 4)
        #expect(store().load().documents.map(\.id) == documents.dropFirst(2).map(\.id))
    }

    @Test func clearAllDeletesEveryFileAndTheKey() throws {
        try store().save(try examples(), relationships: [:])
        try store().clear()
        #expect(files().isEmpty)
        #expect(keys.deletions.withLock { $0 } == 1)
        #expect(try keys.existing() == nil)
    }

    @Test func clearAllFailurePreservesPendingErasureUntilRetried() throws {
        let docs = try Array(examples().prefix(2))
        let saved = store()
        try saved.save([docs[0]], relationships: [:])

        // Directory removal fails, key deletion succeeds.
        saved.removeItem = { _ in throw CocoaError(.fileWriteNoPermission) }
        #expect(throws: CocoaError.self) { try saved.clear() }
        #expect(!files().isEmpty)
        #expect(keys.deletions.withLock { $0 } == 1)

        // Reset, save again, directory removal succeeds while key deletion fails.
        saved.removeItem = { try FileManager.default.removeItem(at: $0) }
        try saved.clear()
        try saved.save([docs[0]], relationships: [:])
        keys.setFailDelete(true)
        #expect(throws: CocoaError.self) { try saved.clear() }
        #expect(files().isEmpty)

        // Save again, fail both directory and key deletion.
        keys.setFailDelete(false)
        try saved.clear()
        try saved.save([docs[0]], relationships: [:])
        saved.removeItem = { _ in throw CocoaError(.fileWriteNoPermission) }
        keys.setFailDelete(true)
        #expect(throws: CocoaError.self) { try saved.clear() }
        #expect(store().load().documents.count == 1)

        // Opening a new document while pending clear fails until erasure can succeed.
        #expect(throws: CocoaError.self) { try saved.save([docs[1]], relationships: [:]) }
        saved.removeItem = { try FileManager.default.removeItem(at: $0) }
        keys.setFailDelete(false)
        try saved.save([docs[1]], relationships: [:])
        let reloaded = store().load()
        #expect(reloaded.documents.map(\.data) == [docs[1].data])
    }

    @Test func aCorruptedKeyStartsEmptyAndStaysWritable() throws {
        final class CorruptedKeys: StoreKeys {
            let deleted = Mutex(false)
            func existing() throws -> SymmetricKey? { throw CorruptedStoreKey() }
            func create() throws -> SymmetricKey { SymmetricKey(size: .bits256) }
            func delete() { deleted.withLock { $0 = true } }
        }
        try store().save(try examples(), relationships: [:])
        let badKeys = CorruptedKeys()
        let recovered = EncryptedStore(directory: directory, keys: badKeys)
        #expect(recovered.load().documents.isEmpty)
        #expect(recovered.isWritable)
        #expect(badKeys.deleted.withLock { $0 })
        #expect(files().isEmpty)
    }

    @Test func anUnreadableIndexLeavesTheStoreAlone() throws {
        try store().save(try examples(), relationships: [:])
        let before = files()
        let locked = store()
        locked.readFile = { url in
            if url.lastPathComponent == EncryptedStore.indexName {
                throw CocoaError(.fileReadNoPermission)
            }
            return try Data(contentsOf: url)
        }
        #expect(locked.load().documents.isEmpty)
        #expect(!locked.isWritable)
        #expect(files() == before)
    }
}
