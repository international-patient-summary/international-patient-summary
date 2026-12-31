import Foundation
import IPSKit
import Security
import Testing

@testable import IPSApp

/// M-STORE-2: the key stays on this device and the files are protected while it is locked.
@MainActor
@Suite struct StoreProtectionTests {
    @Test func theKeyIsReadableOnlyUnlockedAndNeverLeavesThisDevice() throws {
        // Its own Keychain item, so the app's saved summaries keep their key.
        let service = "io.github.internationalpatientsummary.app.tests.\(UUID().uuidString)"
        let keys = KeychainKeys(service: service)
        _ = try keys.create()
        defer { try? keys.delete() }
        var item: CFTypeRef?
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecUseDataProtectionKeychain: true,
            kSecReturnAttributes: true,
        ]
        #expect(SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess)
        let attributes = try #require(item as? [String: Any])
        #expect(attributes[kSecAttrAccessible as String] as? String == kSecAttrAccessibleWhenUnlockedThisDeviceOnly as String)
        #expect((attributes[kSecAttrSynchronizable as String] as? Bool ?? false) == false)
    }

    @Test func theAppsStoreWritesWithCompleteFileProtection() {
        #expect(SummaryStore.encryptedStore().writing.contains(.completeFileProtection))
        #expect(KeychainKeys().service == "io.github.internationalpatientsummary.app.store")
    }
}
