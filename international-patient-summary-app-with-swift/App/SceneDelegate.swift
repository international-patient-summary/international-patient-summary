import UIKit

/// The window: the summaries list and the open summary (side by side when wide), and the privacy cover.
final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?
    private var cover: UIView?

    func scene(
        _ scene: UIScene, willConnectTo session: UISceneSession,
        options connectionOptions: UIScene.ConnectionOptions
    ) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = SplitViewController(store: SummaryStore.shared)
        window.makeKeyAndVisible()
        self.window = window
        // M-LOAD-4: launched by "Open in" from another app.
        connectionOptions.urlContexts.forEach { open($0.url) }
        // M-PRIV-1: whatever is left there is from a launch that ended before reading it.
        AppDelegate.clearInbox()
    }

    // M-LOAD-4: "Open in" while the app is running.
    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        URLContexts.forEach { open($0.url) }
    }

    func open(_ url: URL) {
        guard url.isFileURL, let split = window?.rootViewController as? SplitViewController else { return }
        // Over any sheet or menu the app had open, so the result is seen.
        split.dismiss(animated: false)
        split.openIncoming(url)
    }

    // M-PRIV-2: the app switcher shows a cover, never a patient's record.
    func sceneWillResignActive(_ scene: UIScene) {
        guard cover == nil, let window else { return }
        let cover = PrivacyCoverView(frame: window.bounds)
        cover.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        cover.accessibilityViewIsModal = true
        window.addSubview(cover)
        self.cover = cover
    }

    func sceneDidBecomeActive(_ scene: UIScene) {
        cover?.removeFromSuperview()
        cover = nil
    }
}

/// A plain screen with the app's name.
final class PrivacyCoverView: UIView {
    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = .systemBackground
        let label = UILabel()
        label.text = L10n.text("app.name")
        label.font = .preferredFont(forTextStyle: .title1)
        label.adjustsFontForContentSizeCategory = true
        label.numberOfLines = 0
        label.textAlignment = .center
        label.translatesAutoresizingMaskIntoConstraints = false
        addSubview(label)
        NSLayoutConstraint.activate([
            label.leadingAnchor.constraint(greaterThanOrEqualTo: safeAreaLayoutGuide.leadingAnchor, constant: 24),
            label.trailingAnchor.constraint(lessThanOrEqualTo: safeAreaLayoutGuide.trailingAnchor, constant: -24),
            label.centerXAnchor.constraint(equalTo: centerXAnchor),
            label.centerYAnchor.constraint(equalTo: centerYAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError("not used") }
}
