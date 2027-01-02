import SwiftUI
import WebKit

/// soundLAB for iPad: a full-screen web view on the soundLAB site, with CoreMIDI behind it.
/// Like the Android app it loads the site, so a soundLAB release needs no new app. The site's
/// service worker keeps it working offline after the first visit; before that, the copy inside
/// the app stands in.
@main
struct SoundLabApp: App {
    var body: some Scene {
        WindowGroup { WebShell().ignoresSafeArea().background(Color.black) }
    }
}

struct WebShell: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> WebController { WebController() }
    func updateUIViewController(_ controller: WebController, context: Context) {}
}

final class WebController: UIViewController, WKUIDelegate, WKNavigationDelegate,
                           WKScriptMessageHandler, WKDownloadDelegate {
    private let midi = MIDIBridge()
    private(set) var web: WKWebView!
    private var saved: [ObjectIdentifier: URL] = [:]
    #if SELFTEST
    private var selfTest: SelfTest?
    #endif

    /// Info.plist SLStartURL (ios/project.yml).
    private let start = URL(string: Bundle.main.object(forInfoDictionaryKey: "SLStartURL") as? String ?? "")!
    private var bundled: URL? {
        Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "WebAssets")
    }

    override var prefersStatusBarHidden: Bool { true }

    override func viewDidLoad() {
        super.viewDidLoad()
        show(online: true)
        #if SELFTEST
        selfTest = SelfTest(web: web)
        #endif
    }

    private func show(online: Bool) {
        web?.configuration.userContentController.removeAllScriptMessageHandlers()
        web?.removeFromSuperview()
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        // WKAppBoundDomains + this = service workers, so soundLAB works offline
        config.limitsNavigationsToAppBoundDomains = online
        if let url = Bundle.main.url(forResource: "webmidi", withExtension: "js"),
           let source = try? String(contentsOf: url, encoding: .utf8) {
            config.userContentController.addUserScript(
                WKUserScript(source: source, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        config.userContentController.add(self, name: "coremidi")
        config.userContentController.add(self, name: "wake")
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.uiDelegate = self
        web.navigationDelegate = self
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.isOpaque = false
        web.backgroundColor = .black
        midi.webView = web
        view.addSubview(web)
        if online { web.load(URLRequest(url: start)) }
        else if let bundled { web.loadFileURL(bundled, allowingReadAccessTo: bundled.deletingLastPathComponent()) }
    }

    /// Only soundLAB's own page may reach the MIDI gear, the microphone or the screen lock.
    private func isOurs(_ url: URL?) -> Bool {
        guard let url else { return false }
        return url.isFileURL || (url.scheme == "https" && url.host == start.host && url.path.hasPrefix("/GuitarPak"))
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, isOurs(message.frameInfo.request.url) else { return }
        if message.name == "wake" {
            UIApplication.shared.isIdleTimerDisabled = (message.body as? Bool) ?? false
        } else if let body = message.body as? [String: Any] {
            midi.handle(body)
        }
    }

    // ---- where links go
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        let url = action.request.url
        let main = action.targetFrame?.isMainFrame ?? true
        if !main || isOurs(url) || url?.scheme == "about" || url?.scheme == "blob" { return decisionHandler(.allow) }
        if let url, ["https", "http", "mailto"].contains(url.scheme ?? "") { UIApplication.shared.open(url) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url {
            if isOurs(url) { webView.load(action.request) } else { UIApplication.shared.open(url) }
        }
        return nil
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // a cancelled load or a download is not "no internet"
        if code == NSURLErrorCancelled || code == 102 || webView.configuration.limitsNavigationsToAppBoundDomains == false { return }
        show(online: false)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }

    // ---- microphone (tuner, voice): iPadOS asks once by itself
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(type == .microphone && isOurs(frame.request.url) ? .grant : .deny)
    }

    // ---- the page's own questions; without these a web view answers "no" by itself
    private func ask(_ text: String, field: String?, cancel: Bool, done: @escaping (String?) -> Void) {
        let alert = UIAlertController(title: nil, message: text, preferredStyle: .alert)
        if let field { alert.addTextField { $0.text = field } }
        if cancel { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(nil) }) }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { [weak alert] _ in done(alert?.textFields?.first?.text ?? "") })
        guard let top = Screen.top else { return done(nil) }
        top.present(alert, animated: true)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        ask(message, field: nil, cancel: false) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        ask(message, field: nil, cancel: true) { completionHandler($0 != nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        ask(prompt, field: defaultText ?? "", cancel: true, done: completionHandler)
    }

    // ---- saved files (Backup, MIDI files): the share sheet
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appendingPathComponent((suggestedFilename as NSString).lastPathComponent)
        saved[ObjectIdentifier(download)] = file
        completionHandler(file)
    }
    func downloadDidFinish(_ download: WKDownload) {
        guard let file = saved.removeValue(forKey: ObjectIdentifier(download)) else { return }
        let share = UIActivityViewController(activityItems: [file], applicationActivities: nil)
        share.popoverPresentationController?.sourceView = view
        share.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: 60, width: 1, height: 1)
        Screen.top?.present(share, animated: true)
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        saved.removeValue(forKey: ObjectIdentifier(download))
    }
}
