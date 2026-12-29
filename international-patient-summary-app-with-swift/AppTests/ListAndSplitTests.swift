import CryptoKit
import Foundation
import IPSKit
import Testing
import UIKit

@testable import IPSApp

/// The list by person (M-LIST-*, M-PEOPLE-*), opening (M-LOAD-*), and the split
/// view that holds it (M-TAB-1), driven as a person would, in a window.
@MainActor
@Suite struct ListAndSplitTests {
    private func settle() async throws { try await Task.sleep(for: .milliseconds(300)) }

    /// Wait for `condition`, for as long as a busy machine may need.
    private func wait(until condition: () -> Bool) async throws {
        for _ in 0..<100 where !condition() { try await Task.sleep(for: .milliseconds(100)) }
    }

    /// The alert shown, once it is.
    private func alert(in app: App) async throws -> UIAlertController? {
        try await wait { presented(app) is UIAlertController }
        return presented(app) as? UIAlertController
    }

    /// Dismiss what is shown, and wait until it has gone: until then nothing else can be presented.
    private func dismiss(in app: App) async throws {
        app.split.dismiss(animated: false)
        try await wait { presented(app) == nil }
    }

    /// A presentation from the list is made by the window's root, the split view.
    private func presented(_ app: App) -> UIViewController? {
        app.split.presentedViewController ?? app.list.presentedViewController
    }

    private struct LockedKeys: StoreKeys {
        func existing() throws -> SymmetricKey? { throw CocoaError(.fileReadNoPermission) }
        func create() throws -> SymmetricKey { throw CocoaError(.fileWriteNoPermission) }
        func delete() {}
    }

    private struct App {
        let window: UIWindow
        let split: SplitViewController
        let list: SummaryListViewController
        let store: SummaryStore
    }

    private func launched(_ store: SummaryStore = SummaryStore(saving: nil)) throws -> App {
        let split = SplitViewController(store: store)
        // A window of the running app's scene, so the split view has real traits.
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = split
        window.makeKeyAndVisible()
        split.loadViewIfNeeded()
        split.viewDidAppear(false)
        let navigation = try #require(split.viewController(for: .primary) as? UINavigationController)
        let list = try #require(navigation.viewControllers.first as? SummaryListViewController)
        list.loadViewIfNeeded()
        return App(window: window, split: split, list: list, store: store)
    }

    @Test func anEmptyListShowsTheEmptyStateAndOffersEveryWayToOpen() throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        #expect(app.list.tableView.backgroundView != nil)
        #expect(app.list.numberOfSections(in: app.list.tableView) == 0)
    }

    @Test func loadingExamplesListsPeopleOpensAndDeletesRows() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        app.list.loadExamples()
        try await settle()
        let table: UITableView = app.list.tableView
        #expect(app.store.documents.count == 5)
        #expect(app.list.numberOfSections(in: table) == 3)
        #expect(table.backgroundView == nil)

        for section in 0..<3 {
            #expect(app.list.tableView(table, viewForHeaderInSection: section) != nil)
            for row in 0..<app.list.tableView(table, numberOfRowsInSection: section) {
                let path = IndexPath(row: row, section: section)
                let cell = app.list.tableView(table, cellForRowAt: path)
                app.list.tableView(table, willDisplay: cell, forRowAt: path)
                #expect(cell.accessibilityCustomActions?.count == 1)
                #expect(app.list.tableView(table, contextMenuConfigurationForRowAt: path, point: .zero) != nil)
            }
        }

        // Selecting a row shows that summary beside the list.
        app.list.tableView(table, didSelectRowAt: IndexPath(row: 0, section: 0))
        try await settle()
        #expect(app.split.shownID != nil, "collapsed=\(app.split.isCollapsed) list.split=\(String(describing: app.list.splitViewController))")

        // Deleting the shown summary leaves the secondary column.
        let shown = try #require(app.split.shownID)
        let action = try #require(
            app.list.tableView(table, trailingSwipeActionsConfigurationForRowAt: IndexPath(row: 0, section: 0))?
                .actions.first)
        action.handler(action, UIView()) { _ in }
        try await settle()
        if app.store.documents.contains(where: { $0.id == shown }) { Issue.record("not deleted") }
        #expect(app.split.shownID == nil)
    }

    @Test func theContextMenuTheRotorAndTheKeyboardAllDeleteASummary() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        app.list.loadExamples()
        try await settle()
        let table: UITableView = app.list.tableView
        #expect(app.list.keyCommands == nil, "nothing is open, so there is nothing to delete")

        app.list.tableView(table, didSelectRowAt: IndexPath(row: 0, section: 0))
        try await settle()
        let shown = try #require(app.split.shownID)
        let commands = try #require(app.list.keyCommands)
        #expect(commands.count == 2)
        #expect(app.list.indexPath(of: shown) != nil)
        #expect(app.list.indexPath(of: nil) == nil)

        // The context menu's Delete removes the row's summary.
        let first = IndexPath(row: 0, section: 0)
        #expect(app.list.tableView(table, contextMenuConfigurationForRowAt: first, point: .zero) != nil)
        let item = try #require(app.list.menu(deleting: shown).children.first as? UIAction)
        item.performWithSender(nil, target: nil)
        try await settle()
        #expect(!app.store.documents.contains(where: { $0.id == shown }))
        #expect(app.split.shownID == nil)

        // The rotor's Delete removes the next one.
        let cell = app.list.tableView(table, cellForRowAt: first)
        app.list.tableView(table, willDisplay: cell, forRowAt: first)
        let before = app.store.documents.count
        let rotor = try #require(cell.accessibilityCustomActions?.first)
        #expect(rotor.actionHandler?(rotor) == true)
        try await settle()
        #expect(app.store.documents.count == before - 1)

        // ⌘⌫ deletes the shown summary.
        app.list.tableView(table, didSelectRowAt: first)
        try await settle()
        let open = try #require(app.split.shownID)
        app.list.perform(NSSelectorFromString("deleteShown"))
        try await settle()
        #expect(!app.store.documents.contains(where: { $0.id == open }))
    }

    @Test func pasteOpensTextAndShowsARefusalInWords() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        // The simulator's clipboard is the Mac's, so an empty one cannot be relied on here.
        UIPasteboard.general.string = String(decoding: try #require(Examples.data().first), as: UTF8.self)
        app.list.paste()
        try await settle()
        #expect(app.store.documents.count == 1)

        UIPasteboard.general.string = "{}"
        app.list.paste()
        #expect(try await alert(in: app) != nil, "a refusal is shown in words")
        #expect(app.store.documents.count == 1)
    }

    @Test func aFileIsOpenedOrRefusedAndTheImportPickerOpens() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        let directory = FileManager.default.temporaryDirectory.appending(path: "list-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }

        let good = directory.appending(path: "good.json")
        try #require(Examples.data().first).write(to: good)
        app.list.openIncoming(good)
        try await settle()
        #expect(app.store.documents.count == 1)

        let bad = directory.appending(path: "bad.json")
        try Data("{}".utf8).write(to: bad)
        app.list.documentPicker(UIDocumentPickerViewController(forOpeningContentTypes: [.json]), didPickDocumentsAt: [bad])
        #expect(try await alert(in: app) != nil)
        #expect(!FileManager.default.fileExists(atPath: bad.path()), "the picker's copy is removed")
        try await dismiss(in: app)

        app.list.openIncoming(directory.appending(path: "missing.json"))
        #expect(try await alert(in: app) != nil)
        try await dismiss(in: app)

        app.list.documentPicker(UIDocumentPickerViewController(forOpeningContentTypes: [.json]), didPickDocumentsAt: [])
        app.list.importFile()
        try await settle()
        // The system picker is a remote view; it is enough that asking for it does not fail.
    }

    @Test func theSplitViewForwardsOpeningAndForgetsWhatIsGone() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        app.split.openIncoming(URL(fileURLWithPath: "/nonexistent/x.json"))
        app.split.perform(NSSelectorFromString("loadExamples"))
        try await settle()
        #expect(app.store.documents.count == 5)
        let document = try #require(app.store.documents.first)
        app.split.show(document)
        #expect(app.split.shownID == document.id)
        app.split.deleteShown()
        try await settle()
        #expect(app.split.shownID == nil)
        app.store.clear()
        try await settle()
        #expect(app.split.shownID == nil)
        app.list.layoutChanged()
        app.split.splitViewControllerDidCollapse(app.split)
        app.split.splitViewControllerDidExpand(app.split)
    }

    @Test func anUnreadableStoreShowsAProblemAlertAndRetryTriesAgain() async throws {
        let directory = FileManager.default.temporaryDirectory.appending(path: "locked-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = SummaryStore(saving: EncryptedStore(directory: directory, keys: LockedKeys()))
        #expect(store.saving == .unavailable)
        let app = try launched(store)
        defer { withExtendedLifetime(app.window) {} }
        let alert = try #require(try await alert(in: app))
        #expect(alert.actions.count == 2)
        #expect(alert.view.accessibilityIdentifier == "storageProblem")
    }

    @Test func theProblemAlertsButtonsAndTheCommandKeysRunTheListsActions() async throws {
        let directory = FileManager.default.temporaryDirectory.appending(path: "locked-\(UUID().uuidString)")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = SummaryStore(saving: EncryptedStore(directory: directory, keys: LockedKeys()))
        let app = try launched(store)
        defer { withExtendedLifetime(app.window) {} }

        // OK dismisses the alert's record of itself; the problem is not shown twice.
        let alert = try #require(try await alert(in: app))
        let ok = try #require(alert.actions.first(where: { $0.style == .cancel }))
        let okHandler = unsafeBitCast(ok.value(forKey: "handler") as AnyObject, to: (@convention(block) (UIAlertAction) -> Void).self)
        okHandler(ok)

        // Retry dismisses, tries the store again, and shows the problem again while it persists.
        let retry = try #require(alert.actions.first(where: { $0.style == .default }))
        let retryHandler = unsafeBitCast(retry.value(forKey: "handler") as AnyObject, to: (@convention(block) (UIAlertAction) -> Void).self)
        retryHandler(retry)
        try await settle()

        // The command keys name the three ways to open, and each runs the list's action.
        let keys = try #require(app.split.keyCommands)
        #expect(keys.compactMap(\.input) == ["o", "v", "e"])
        UIPasteboard.general.string = "{}"
        for key in keys where key.input != "o" {
            app.split.perform(key.action)
            try await settle()
        }
    }

    @Test func droppingAFileOrTextOpensItThroughTheSameCheck() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        let table: UITableView = app.list.tableView
        let example = try #require(Examples.data().first)
        let file = FileManager.default.temporaryDirectory.appending(path: "drop-\(UUID().uuidString).json")
        try example.write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }

        let json = NSItemProvider(contentsOf: file)!
        let text = NSItemProvider(object: String(decoding: example, as: UTF8.self) as NSString)
        let other = NSItemProvider(object: NSString("x"))
        #expect(app.list.tableView(table, canHandle: FakeDropSession([json])))
        #expect(app.list.tableView(table, canHandle: FakeDropSession([text])))
        #expect(!app.list.tableView(table, canHandle: FakeDropSession([json, text])))
        _ = other
        let proposal = app.list.tableView(
            table, dropSessionDidUpdate: FakeDropSession([json]), withDestinationIndexPath: nil)
        #expect(proposal.operation == .copy)

        app.list.tableView(table, performDropWith: FakeDropCoordinator([]))
        app.list.tableView(table, performDropWith: FakeDropCoordinator([json]))
        try await settle()
        #expect(app.store.documents.count == 1)
        app.list.tableView(table, performDropWith: FakeDropCoordinator([text]))
        try await settle()
        #expect(app.store.documents.count == 2)
    }

    @Test func openIncomingRemovesInboxCopyOnly() throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        let docs = try #require(
            FileManager.default.urls(for: .documentDirectory, in: .userDomainMask).first)
        let inbox = docs.appending(path: "Inbox", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: inbox, withIntermediateDirectories: true)
        let example = try #require(Examples.data().first)

        let inboxFile = inbox.appending(path: "incoming-\(UUID().uuidString).json")
        try example.write(to: inboxFile)
        defer { try? FileManager.default.removeItem(at: inboxFile) }
        app.list.openIncoming(inboxFile)
        #expect(!FileManager.default.fileExists(atPath: inboxFile.path(percentEncoded: false)))

        let outside = docs.appending(path: "outside-\(UUID().uuidString).json")
        try example.write(to: outside)
        defer { try? FileManager.default.removeItem(at: outside) }
        let traversal = inbox.appending(path: "../\(outside.lastPathComponent)")
        app.list.openIncoming(traversal)
        #expect(FileManager.default.fileExists(atPath: outside.path(percentEncoded: false)))
    }

    @Test func thePersonMenuSetsRelationshipAndConfirmsForget() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        app.list.loadExamples()
        try await settle()
        let table: UITableView = app.list.tableView
        let header = try #require(app.list.tableView(table, viewForHeaderInSection: 0))
        func findButton(in view: UIView) -> UIButton? {
            if let button = view as? UIButton, button.menu != nil { return button }
            for child in view.subviews { if let found = findButton(in: child) { return found } }
            return nil
        }
        let button = try #require(findButton(in: header))
        let menu = try #require(button.menu)
        let submenus = menu.children.compactMap { $0 as? UIMenu }
        let relationshipAction = try #require(
            submenus.first?.children.compactMap { $0 as? UIAction }
                .first { $0.title == L10n.relationship(.parent) })
        let person = try #require(app.store.people.first)
        relationshipAction.performWithSender(nil, target: nil)
        try await settle()
        #expect(app.store.relationship(of: person) == .parent)

        let forgetAction = try #require(submenus.last?.children.first as? UIAction)
        forgetAction.performWithSender(nil, target: nil)
        let confirm = try #require(try await alert(in: app))
        let destructive = try #require(confirm.actions.first { $0.style == .destructive })
        let handler = unsafeBitCast(
            destructive.value(forKey: "handler") as AnyObject,
            to: (@convention(block) (UIAlertAction) -> Void).self)
        let before = app.store.documents.count
        handler(destructive)
        try await settle()
        #expect(app.store.documents.count == before - person.documents.count)
    }

    @Test func toolbarMenuAboutButtonAndPlainNavigationPushWork() async throws {
        let app = try launched()
        defer { withExtendedLifetime(app.window) {} }
        let openMenu = try #require(app.list.navigationItem.rightBarButtonItem?.menu)
        let examplesAction = try #require(
            openMenu.children.compactMap { $0 as? UIAction }
                .first { $0.title == L10n.text("list.examples") })
        examplesAction.performWithSender(nil, target: nil)
        try await settle()
        #expect(app.store.documents.count == 5)

        let aboutAction = try #require(app.list.navigationItem.leftBarButtonItem?.primaryAction)
        aboutAction.performWithSender(nil, target: nil)
        try await settle()
        #expect(app.list.navigationController?.topViewController is AboutViewController)

        // Outside a SplitViewController, opening a document pushes SummaryViewController on the stack.
        let standaloneStore = SummaryStore(saving: nil)
        let standaloneList = SummaryListViewController(store: standaloneStore)
        let nav = UINavigationController(rootViewController: standaloneList)
        let scene = try #require(UIApplication.shared.connectedScenes.first as? UIWindowScene)
        let window = UIWindow(windowScene: scene)
        window.rootViewController = nav
        window.makeKeyAndVisible()
        defer { withExtendedLifetime(window) {} }
        standaloneList.loadViewIfNeeded()
        UIPasteboard.general.items = []
        standaloneList.paste()
        try await wait { nav.presentedViewController is UIAlertController }
        #expect((nav.presentedViewController as? UIAlertController)?.title == L10n.text("paste.empty"))
        nav.dismiss(animated: false)
        try await wait { nav.presentedViewController == nil }

        let file = FileManager.default.temporaryDirectory.appending(path: "standalone-\(UUID().uuidString).json")
        try #require(Examples.data().first).write(to: file)
        defer { try? FileManager.default.removeItem(at: file) }
        standaloneList.openIncoming(file)
        try await settle()
        #expect(nav.topViewController is SummaryViewController)
    }
}
