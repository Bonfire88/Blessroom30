import UIKit
import WebKit
import UniformTypeIdentifiers
import PDFKit
import QuickLook
import PhotosUI
import UserNotifications

final class StudySupport: NSObject, WKScriptMessageHandler, UIDocumentPickerDelegate, PHPickerViewControllerDelegate, QLPreviewControllerDataSource, UNUserNotificationCenterDelegate {
    weak var webView: WKWebView?
    private var pickerReply: String?
    private var previewURL: URL?
    private var files: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("StudyFiles", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }
    private var presenter: UIViewController? {
        var vc = webView?.window?.rootViewController
        while let next = vc?.presentedViewController { vc = next }
        return vc
    }
    private func reply(_ id: String, _ value: Any = NSNull(), error: String? = nil) {
        let args: [Any] = [id, value, error as Any? ?? NSNull()]
        guard let data = try? JSONSerialization.data(withJSONObject: args), let json = String(data: data, encoding: .utf8) else { return }
        DispatchQueue.main.async { [weak self] in self?.webView?.evaluateJavaScript("window.blessroomReply(...\(json))", completionHandler: nil) }
    }
    private func file(_ id: String) -> URL? {
        guard id.count < 180, !id.contains("/"), !id.contains("\\"), !id.contains(".."), !id.isEmpty else { return nil }
        return files.appendingPathComponent(id)
    }
    private func store(_ source: URL) throws -> [String: String] {
        let size = try source.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        guard size <= 100 * 1024 * 1024 else { throw NSError(domain: "Study", code: 1, userInfo: [NSLocalizedDescriptionKey: "Файл больше 100 МБ."]) }
        let id = UUID().uuidString + "." + source.pathExtension.lowercased()
        try FileManager.default.copyItem(at: source, to: files.appendingPathComponent(id))
        return ["id": id, "name": source.lastPathComponent]
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let data = message.body as? [String: Any], let id = data["id"] as? String, let action = data["action"] as? String else { return }
        do {
            switch action {
            case "choose":
                guard pickerReply == nil, let host = presenter else { reply(id, error: "Выбор файла уже открыт."); return }
                pickerReply = id
                if data["kind"] as? String == "photo" {
                    var config = PHPickerConfiguration(); config.filter = .images; config.selectionLimit = 0
                    let picker = PHPickerViewController(configuration: config); picker.delegate = self; host.present(picker, animated: true)
                } else {
                    let types: [UTType] = data["kind"] as? String == "book" ? [.pdf, .epub, UTType(filenameExtension: "fb2") ?? .xml] : [.item]
                    let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
                    picker.allowsMultipleSelection = true; picker.delegate = self; host.present(picker, animated: true)
                }
            case "paste": reply(id, UIPasteboard.general.string ?? "")
            case "read", "remove", "open":
                guard let fileId = data["fileId"] as? String, let url = file(fileId) else { reply(id, error: "Некорректный файл."); return }
                if action == "remove" { if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }; reply(id) }
                else if action == "read" { let bytes = try Data(contentsOf: url); reply(id, bytes.base64EncodedString()) }
                else {
                    guard FileManager.default.fileExists(atPath: url.path) else { reply(id, error: "Файл не найден."); return }
                    if url.pathExtension.lowercased() == "pdf" {
                        guard let document = PDFDocument(url: url) else { reply(id, error: "Не удалось открыть PDF."); return }
                        let reader = StudyPDFController(document: document, key: fileId); reader.title = data["name"] as? String
                        let navigation = UINavigationController(rootViewController: reader); navigation.modalPresentationStyle = .fullScreen; presenter?.present(navigation, animated: true)
                    } else { previewURL = url; let preview = QLPreviewController(); preview.dataSource = self; presenter?.present(preview, animated: true) }
                    reply(id)
                }
            case "authorize":
                UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { granted, error in self.reply(id, granted, error: error?.localizedDescription) }
            case "notifications":
                updateNotifications(data, id: id)
            default: reply(id, error: "Неизвестное действие.")
            }
        } catch { reply(id, error: error.localizedDescription) }
    }
    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let id = pickerReply else { return }; pickerReply = nil
        var records = [[String: String]]()
        do { for url in urls { let access = url.startAccessingSecurityScopedResource(); defer { if access { url.stopAccessingSecurityScopedResource() } }; records.append(try store(url)) }; reply(id, records) }
        catch { for record in records { if let path = file(record["id"] ?? "") { try? FileManager.default.removeItem(at: path) } }; reply(id, error: error.localizedDescription) }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { if let id = pickerReply { reply(id, []); pickerReply = nil } }
    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        picker.dismiss(animated: true)
        guard let id = pickerReply else { return }; pickerReply = nil
        let group = DispatchGroup(), lock = NSLock()
        var records = [[String: String]](), failure: String?
        for result in results {
            group.enter()
            result.itemProvider.loadFileRepresentation(forTypeIdentifier: UTType.image.identifier) { url, error in
                defer { group.leave() }
                do { guard let url = url else { throw error ?? NSError(domain: "Study", code: 2, userInfo: [NSLocalizedDescriptionKey: "Не удалось загрузить фото."]) }; let record = try self.store(url); lock.lock(); records.append(record); lock.unlock() }
                catch { lock.lock(); failure = error.localizedDescription; lock.unlock() }
            }
        }
        group.notify(queue: .main) { if let error = failure { for record in records { if let url = self.file(record["id"] ?? "") { try? FileManager.default.removeItem(at: url) } }; self.reply(id, error: error) } else { self.reply(id, records) } }
    }
    func numberOfPreviewItems(in controller: QLPreviewController) -> Int { previewURL == nil ? 0 : 1 }
    func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem { previewURL! as NSURL }
    private func updateNotifications(_ data: [String: Any], id: String) {
        let center = UNUserNotificationCenter.current(); center.delegate = self
        center.getPendingNotificationRequests { requests in
            center.removePendingNotificationRequests(withIdentifiers: requests.filter { $0.identifier.hasPrefix("homework-") }.map(\.identifier))
            guard data["enabled"] as? Bool == true else { self.reply(id); return }
            center.getNotificationSettings { settings in
                guard settings.authorizationStatus == .authorized || settings.authorizationStatus == .provisional else { self.reply(id, error: "Разреши уведомления в настройках iPhone."); return }
                let formatter = ISO8601DateFormatter(); formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
                let items = (data["items"] as? [[String: String]] ?? []).sorted { ($0["date"] ?? "") < ($1["date"] ?? "") }
                let group = DispatchGroup(), lock = NSLock(); var failure: String?
                for item in items.prefix(60) {
                    guard let key = item["id"], let raw = item["date"], let due = formatter.date(from: raw), due > Date(), let fire = Calendar.current.date(byAdding: .day, value: -2, to: due) else { continue }
                    let lateKey = "homework-notified-" + key + "-" + raw
                    if fire <= Date() && UserDefaults.standard.bool(forKey: lateKey) { continue }
                    let content = UNMutableNotificationContent(); content.title = "ДЗ · " + (item["subject"] ?? "Урок"); content.body = item["text"].flatMap { $0.isEmpty ? nil : $0 } ?? "Открой задание и вложения в Blessroom"; content.sound = .default
                    let trigger: UNNotificationTrigger = fire <= Date() ? UNTimeIntervalNotificationTrigger(timeInterval: 1, repeats: false) : UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year,.month,.day,.hour,.minute], from: fire), repeats: false)
                    group.enter(); center.add(UNNotificationRequest(identifier: "homework-" + key, content: content, trigger: trigger)) { error in
                        if let error = error { lock.lock(); failure = error.localizedDescription; lock.unlock() }
                        else { UserDefaults.standard.set(true, forKey: lateKey) }
                        group.leave()
                    }
                }
                group.notify(queue: .main) { self.reply(id, error: failure) }
            }
        }
    }
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification, withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) { completionHandler([.banner,.sound]) }
}

final class StudyPDFController: UIViewController {
    private let pdf = PDFView(), document: PDFDocument, key: String
    init(document: PDFDocument, key: String) { self.document = document; self.key = key; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemBackground
        pdf.document = document; pdf.autoScales = true; pdf.displayDirection = .horizontal; pdf.displayMode = .singlePage; pdf.usePageViewController(true)
        pdf.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(pdf)
        NSLayoutConstraint.activate([pdf.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),pdf.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),pdf.leadingAnchor.constraint(equalTo: view.leadingAnchor),pdf.trailingAnchor.constraint(equalTo: view.trailingAnchor)])
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "Готово", style: .done, target: self, action: #selector(closeReader))
        let minus = UIBarButtonItem(title: "−", style: .plain, target: self, action: #selector(smaller)), plus = UIBarButtonItem(title: "+", style: .plain, target: self, action: #selector(larger))
        navigationItem.rightBarButtonItems = [plus,minus]
        toolbarItems = [UIBarButtonItem(title: "‹ Назад", style: .plain, target: self, action: #selector(previous)),UIBarButtonItem(barButtonSystemItem: .flexibleSpace, target: nil, action: nil),UIBarButtonItem(title: "Далее ›", style: .plain, target: self, action: #selector(nextPage))]; navigationController?.setToolbarHidden(false, animated: false)
        if let page = document.page(at: UserDefaults.standard.integer(forKey: "book-page-" + key)) { pdf.go(to: page) }
        NotificationCenter.default.addObserver(self, selector: #selector(savePage), name: .PDFViewPageChanged, object: pdf)
    }
    deinit { NotificationCenter.default.removeObserver(self) }
    @objc private func savePage() { if let page = pdf.currentPage { UserDefaults.standard.set(document.index(for: page), forKey: "book-page-" + key) } }
    @objc private func closeReader() { savePage(); dismiss(animated: true) }
    @objc private func previous() { pdf.goToPreviousPage(nil) }
    @objc private func nextPage() { pdf.goToNextPage(nil) }
    @objc private func smaller() { pdf.zoomOut(nil) }
    @objc private func larger() { pdf.zoomIn(nil) }
}
