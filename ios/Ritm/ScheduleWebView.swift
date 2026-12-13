import SwiftUI
import UIKit
import WebKit

struct ScheduleWebView: UIViewRepresentable {
    private static let storageKey = "ritm.schedule.v1"

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        let controller = configuration.userContentController
        controller.add(context.coordinator, name: "scheduleStore")
        controller.add(context.coordinator, name: "layoutStore")
        controller.add(context.coordinator, name: "haptic")
        controller.add(context.coordinator, name: "studyStore")
        controller.add(context.coordinator.studySupport, name: "study")

        // UserDefaults keeps the schedule independent of WebKit's file origin
        // and of the app-bundle path, which changes when an app is updated.
        let saved = UserDefaults.standard.string(forKey: Self.storageKey) ?? "[]"
        let encoded = try! JSONSerialization.data(withJSONObject: [saved, UserDefaults.standard.string(forKey: "blessroom.layout.v1") ?? "time-first", UserDefaults.standard.string(forKey: "blessroom.study.v1") ?? "{}"] )
        let literal = String(decoding: encoded, as: UTF8.self)
        let bridge = """
        (() => {
            let saved = \(literal)[0];
            let layout = \(literal)[1];
            let study = \(literal)[2] || "{}";
            Object.defineProperty(window, 'ritmNative', {
                value: Object.freeze({
                    getSchedule: () => saved,
                    getStudy: () => study,
                    saveStudy: value => {
                        if (typeof value !== 'string' || value.length > 4194304) throw new Error('Too much study data');
                        window.webkit.messageHandlers.studyStore.postMessage(value);
                        study = value;
                    },
                    haptic: () => window.webkit.messageHandlers.haptic.postMessage(null),
                    getLayout: () => layout,
                    saveLayout: value => {
                        if (!['name-first', 'time-first'].includes(value)) throw new Error('Invalid layout');
                        window.webkit.messageHandlers.layoutStore.postMessage(value);
                        layout = value;
                    },
                    saveSchedule: value => {
                        if (typeof value !== 'string' || value.length > 524288) {
                            throw new Error('Invalid schedule');
                        }
                        window.webkit.messageHandlers.scheduleStore.postMessage(value);
                        saved = value;
                    }
                }),
                writable: false,
                configurable: false
            });
        })();
        """
        controller.addUserScript(WKUserScript(source: bridge, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        context.coordinator.studySupport.webView = webView
        webView.uiDelegate = context.coordinator.studySupport
        webView.isOpaque = false
        webView.backgroundColor = UIColor(red: 23 / 255, green: 18 / 255, blue: 15 / 255, alpha: 1)
        webView.scrollView.backgroundColor = webView.backgroundColor
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        webView.scrollView.keyboardDismissMode = .interactive
        webView.allowsBackForwardNavigationGestures = false
        webView.pageZoom = 1
        webView.scrollView.pinchGestureRecognizer?.isEnabled = false
        webView.scrollView.bounces = false

        guard let index = Bundle.main.url(forResource: "index", withExtension: "html", subdirectory: "web") else {
            assertionFailure("Web assets missing. Run node ios/prepare-web.mjs before building.")
            webView.loadHTMLString("<meta name='viewport' content='width=device-width'><p>Не удалось загрузить расписание.</p>", baseURL: nil)
            return webView
        }
        context.coordinator.webDirectory = index.deletingLastPathComponent()
        webView.loadFileURL(index, allowingReadAccessTo: index.deletingLastPathComponent())
        return webView
    }

    func updateUIView(_ uiView: WKWebView, context: Context) {}

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "scheduleStore")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "layoutStore")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "haptic")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "study")
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: "studyStore")
        uiView.navigationDelegate = nil
        uiView.uiDelegate = nil
    }

    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate {
        var webDirectory: URL?
        let studySupport = StudySupport()

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            if message.name == "studyStore", message.frameInfo.isMainFrame, let value = message.body as? String,
               let bytes = value.data(using: .utf8), bytes.count <= 4194304,
               (try? JSONSerialization.jsonObject(with: bytes)) is [String: Any] {
                UserDefaults.standard.set(value, forKey: "blessroom.study.v1")
                return
            }
            if message.name == "haptic", message.frameInfo.isMainFrame {
                UIImpactFeedbackGenerator(style: .light).impactOccurred()
                return
            }
            if message.name == "layoutStore", message.frameInfo.isMainFrame,
               let value = message.body as? String, ["name-first", "time-first"].contains(value) {
                UserDefaults.standard.set(value, forKey: "blessroom.layout.v1")
                return
            }
            guard message.name == "scheduleStore", message.frameInfo.isMainFrame,
                  let value = message.body as? String,
                  let data = value.data(using: .utf8), data.count <= 524288,
                  let records = try? JSONSerialization.jsonObject(with: data),
                  records is [Any] else { return }
            UserDefaults.standard.set(value, forKey: ScheduleWebView.storageKey)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url, let directory = webDirectory else {
                decisionHandler(.cancel)
                return
            }
            let path = url.standardizedFileURL.path
            if navigationAction.targetFrame?.isMainFrame == false && url.absoluteString == "about:srcdoc" {
                decisionHandler(.allow)
                return
            }
            let allowed = url.isFileURL && path.hasPrefix(directory.standardizedFileURL.path + "/")
            decisionHandler(allowed ? .allow : .cancel)
        }
    }
}
