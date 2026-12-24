import CryptoKit
import Foundation
import IPSKit
import Synchronization
import Testing

@testable import IPSApp

/// The open summaries, their people and relationships, and the share file
/// (M-PEOPLE-*, M-PRIV-3, M-SHARE-1), in memory: the app's own store, no disk.
@MainActor
@Suite struct SummaryStoreTests {
    @Test func theFiveExamplesShipInTheApp() {
        #expect(Examples.data().count == Examples.names.count)
    }

    @Test func openingKeepsTheNewestOnTopAndRefusesWhatIsNotASummary() throws {
        let store = SummaryStore(saving: nil)
        let data = Examples.data()
        for bytes in data { store.open(bytes) }
        #expect(store.documents.count == 5)
        #expect(store.documents.first?.data == data.last)
        guard case .failure = store.open(Data("{}".utf8)) else {
            Issue.record("a non-summary was opened")
            return
        }
        #expect(store.documents.count == 5)
        #expect(store.saving == .saved)
    }

    @Test func peopleRelationshipsAndForgetting() throws {
        let store = SummaryStore(saving: nil)
        Examples.data().forEach { store.open($0) }
        let people = store.people
        #expect(people.count == 3)
        #expect(store.hasSeveralPeople)

        let first = try #require(people.first)
        store.setRelationship(.parent, for: first)
        #expect(store.relationship(of: try #require(store.person(of: first.documents[0].id))) == .parent)

        let id = first.documents[0].id
        store.remove(id)
        #expect(store.documents.contains { $0.id == id } == false)
        #expect(store.person(of: id) == nil)

        let again = try #require(store.people.first)
        store.forget(again)
        #expect(store.people.count == 2)

        store.clear()
        #expect(store.documents.isEmpty)
        #expect(!store.hasSeveralPeople)
    }

    @Test func aChangeIsAnnounced() {
        let store = SummaryStore(saving: nil)
        var heard = 0
        let token = NotificationCenter.default.addObserver(
            forName: SummaryStore.changed, object: store, queue: nil
        ) { _ in MainActor.assumeIsolated { heard += 1 } }
        defer { NotificationCenter.default.removeObserver(token) }
        Examples.data().prefix(2).forEach { store.open($0) }
        store.retry()
        #expect(heard == 3)
    }

    @Test func clearAllFailureSetsUnsavedAndRetryCompletesErasure() throws {
        final class FlakyKeys: StoreKeys {
            private let value = Mutex<SymmetricKey?>(nil)
            let failDelete = Mutex(true)
            func existing() throws -> SymmetricKey? { value.withLock { $0 } }
            func create() throws -> SymmetricKey {
                let key = SymmetricKey(size: .bits256)
                value.withLock { $0 = key }
                return key
            }
            func delete() throws {
                if failDelete.withLock({ $0 }) { throw CocoaError(.fileWriteNoPermission) }
                value.withLock { $0 = nil }
            }
        }
        let dir = FileManager.default.temporaryDirectory.appending(path: "summary-store-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: dir) }
        let keys = FlakyKeys()
        let store = SummaryStore(saving: EncryptedStore(directory: dir, keys: keys))
        store.open(try #require(Examples.data().first))
        #expect(store.saving == .saved)

        store.clear()
        #expect(store.documents.isEmpty)
        #expect(store.saving == .unsaved)

        keys.failDelete.withLock { $0 = false }
        store.retry()
        #expect(store.saving == .saved)
        let reloaded = SummaryStore(saving: EncryptedStore(directory: dir, keys: keys))
        #expect(reloaded.documents.isEmpty)
    }

    /// M-STORE-5: what is saved comes back under what was opened while it could not be read.
    @Test func tryAgainKeepsWhatWasSavedAndWhatWasOpenedMeanwhile() throws {
        final class KeysAfterUnlock: StoreKeys {
            private let key = SymmetricKey(size: .bits256)
            let locked = Mutex(false)
            func existing() throws -> SymmetricKey? {
                if locked.withLock({ $0 }) { throw CocoaError(.fileReadNoPermission) }
                return key
            }
            func create() throws -> SymmetricKey { key }
            func delete() {}
        }
        let directory = FileManager.default.temporaryDirectory.appending(path: "unlocked-\(UUID().uuidString)")
        defer { try? FileManager.default.removeItem(at: directory) }
        let keys = KeysAfterUnlock()
        let examples = Examples.data()
        SummaryStore(saving: EncryptedStore(directory: directory, keys: keys)).open(examples[0])

        keys.locked.withLock { $0 = true }
        let store = SummaryStore(saving: EncryptedStore(directory: directory, keys: keys))
        #expect(store.saving == .unavailable)
        #expect(store.documents.isEmpty)
        store.open(examples[1])
        #expect(store.saving == .unavailable)

        keys.locked.withLock { $0 = false }
        store.retry()
        #expect(store.saving == .saved)
        #expect(store.documents.map(\.data) == [examples[1], examples[0]])
        let reloaded = SummaryStore(saving: EncryptedStore(directory: directory, keys: keys))
        #expect(reloaded.documents.map(\.data) == [examples[1], examples[0]])
    }
}
