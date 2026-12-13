import UIKit
import WebKit
import UniformTypeIdentifiers
import PDFKit
import QuickLook
import PhotosUI
import UserNotifications

final class StudySupport: NSObject, WKScriptMessageHandler, WKUIDelegate, UIDocumentPickerDelegate, PHPickerViewControllerDelegate, QLPreviewControllerDataSource, UNUserNotificationCenterDelegate {
    weak var webView: WKWebView?
    private var pickerReply: String?
    private var exportReply: String?
    private var exportDirectory: URL?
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
                    let types: [UTType] = data["kind"] as? String == "book" ? [.pdf, .epub, UTType(filenameExtension: "fb2") ?? .xml, UTType(filenameExtension: "doc") ?? .data, UTType(filenameExtension: "docx") ?? .data] : data["kind"] as? String == "schedule" ? [.json, .zip] : [.item]
                    let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: true)
                    picker.allowsMultipleSelection = data["kind"] as? String != "schedule"; picker.delegate = self; host.present(picker, animated: true)
                }
            case "exportSchedule", "exportFile":
                let bytes = (data["base64"] as? String).flatMap { Data(base64Encoded: $0) } ?? (data["json"] as? String)?.data(using: .utf8)
                guard exportReply == nil, let host = presenter, let bytes = bytes, bytes.count <= 536_870_912,
                      let filename = data["filename"] as? String, filename.range(of: #"^Blessroom-[0-9]{4}-[0-9]{2}-[0-9]{2}(-homework|-all)?\.(json|zip)$"#, options: .regularExpression) != nil else { reply(id, error: "Не удалось экспортировать файл."); return }
                let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                let url = directory.appendingPathComponent(filename); try bytes.write(to: url, options: .atomic)
                exportDirectory = directory; exportReply = id
                let picker = UIDocumentPickerViewController(forExporting: [url], asCopy: true); picker.delegate = self; host.present(picker, animated: true)
            case "paste": reply(id, UIPasteboard.general.string ?? "")
            case "openURL":
                guard let raw = data["url"] as? String, let url = URL(string: raw), ["https", "http"].contains(url.scheme?.lowercased() ?? "") else { reply(id, error: "Некорректная ссылка."); return }
                UIApplication.shared.open(url, options: [:]) { opened in self.reply(id, opened, error: opened ? nil : "Не удалось открыть ссылку.") }
            case "write":
                guard let name = data["name"] as? String, name.count <= 500, let encoded = data["base64"] as? String, let bytes = Data(base64Encoded: encoded), bytes.count <= 104_857_600 else { reply(id, error: "Не удалось восстановить файл."); return }
                let ext = (name as NSString).pathExtension.filter { $0.isLetter || $0.isNumber }.prefix(12)
                let key = UUID().uuidString + (ext.isEmpty ? "" : "." + String(ext))
                try bytes.write(to: files.appendingPathComponent(key), options: .atomic); reply(id, ["id":key,"name":name])
            case "thumbnail":
                guard let fileId = data["fileId"] as? String, let url = file(fileId), let image = UIImage(contentsOfFile: url.path) else { reply(id, error: "Не удалось открыть фото."); return }
                let scale = min(128 / max(1,image.size.width),128 / max(1,image.size.height)), size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
                let thumbnail = UIGraphicsImageRenderer(size: size).image { _ in image.draw(in: CGRect(origin: .zero, size: size)) }
                guard let bytes = thumbnail.jpegData(compressionQuality: 0.7) else { reply(id, error: "Не удалось создать миниатюру."); return }; reply(id, bytes.base64EncodedString())
            case "read", "remove", "open":
                guard let fileId = data["fileId"] as? String, let url = file(fileId) else { reply(id, error: "Некорректный файл."); return }
                if action == "remove" { if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }; try? FileManager.default.removeItem(at: url.appendingPathExtension("reader.pdf")); reply(id) }
                else if action == "read" { let bytes = try Data(contentsOf: url); reply(id, bytes.base64EncodedString()) }
                else {
                    guard FileManager.default.fileExists(atPath: url.path) else { reply(id, error: "Файл не найден."); return }
                    if ["doc", "docx"].contains(url.pathExtension.lowercased()) {
                        let reader = StudyWordController(url: url, key: fileId); reader.title = data["name"] as? String
                        let navigation = UINavigationController(rootViewController: reader); navigation.modalPresentationStyle = .fullScreen; presenter?.present(navigation, animated: false)
                    } else if url.pathExtension.lowercased() == "pdf" {
                        guard let document = PDFDocument(url: url) else { reply(id, error: "Не удалось открыть PDF."); return }
                        let reader = StudyPDFController(document: document, key: fileId); reader.title = data["name"] as? String
                        let navigation = UINavigationController(rootViewController: reader); navigation.modalPresentationStyle = .fullScreen; presenter?.present(navigation, animated: false)
                    } else { previewURL = url; let preview = QLPreviewController(); preview.dataSource = self; presenter?.present(preview, animated: false) }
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
        if let id = exportReply { cleanExport(); reply(id); return }
        guard let id = pickerReply else { return }; pickerReply = nil
        var records = [[String: String]]()
        do { for url in urls { let access = url.startAccessingSecurityScopedResource(); defer { if access { url.stopAccessingSecurityScopedResource() } }; records.append(try store(url)) }; reply(id, records) }
        catch { for record in records { if let path = file(record["id"] ?? "") { try? FileManager.default.removeItem(at: path) } }; reply(id, error: error.localizedDescription) }
    }
    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { if let id = exportReply { cleanExport(); reply(id); return }; if let id = pickerReply { reply(id, []); pickerReply = nil } }
    private func cleanExport() { if let directory = exportDirectory { try? FileManager.default.removeItem(at: directory) }; exportDirectory = nil; exportReply = nil }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        guard let host = presenter else { completionHandler(false); return }
        let alert = UIAlertController(title: "Blessroom", message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "Отмена", style: .cancel) { _ in completionHandler(false) })
        alert.addAction(UIAlertAction(title: "Продолжить", style: .default) { _ in completionHandler(true) }); host.present(alert, animated: true)
    }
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
                let items = (data["requests"] as? [[String: Any]] ?? []).sorted { ($0["date"] as? String ?? "") < ($1["date"] as? String ?? "") }
                let group = DispatchGroup(), lock = NSLock(); var failure: String?
                for item in items.prefix(60) {
                    guard let key = item["id"] as? String, let raw = item["date"] as? String, let fire = formatter.date(from: raw) else { continue }
                    let immediate = item["immediate"] as? Bool == true, lateKey = "homework-notified-" + (item["lateToken"] as? String ?? key)
                    if immediate && UserDefaults.standard.bool(forKey: lateKey) { continue }
                    if !immediate && fire <= Date() { continue }
                    let content = UNMutableNotificationContent(); content.title = item["title"] as? String ?? "ДЗ"; content.body = item["body"] as? String ?? "Открой задание в Blessroom"; content.sound = .default
                    let trigger: UNNotificationTrigger = immediate ? UNTimeIntervalNotificationTrigger(timeInterval: max(1,fire.timeIntervalSinceNow), repeats: false) : UNCalendarNotificationTrigger(dateMatching: Calendar.current.dateComponents([.year,.month,.day,.hour,.minute,.second], from: fire), repeats: false)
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
    private let pageLabel = UILabel(), track = StudyPageTrack()
    init(document: PDFDocument, key: String) { self.document = document; self.key = key; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemBackground
        pdf.document = document; pdf.autoScales = true; pdf.displayDirection = .horizontal; pdf.displayMode = .singlePage; pdf.usePageViewController(true)
        pdf.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(pdf)
        let controls = UIStackView(); controls.axis = .horizontal; controls.alignment = .center; controls.distribution = .fill; controls.spacing = 8
        func control(_ symbol: String, _ label: String, _ action: Selector) -> UIButton { let button = UIButton(type: .system); button.setImage(UIImage(systemName: symbol), for: .normal); button.accessibilityLabel = label; button.addTarget(self, action: action, for: .touchUpInside); button.widthAnchor.constraint(equalToConstant: 44).isActive = true; button.heightAnchor.constraint(equalToConstant: 44).isActive = true; return button }
        pageLabel.textAlignment = .center; pageLabel.font = .monospacedDigitSystemFont(ofSize: 13, weight: .regular); pageLabel.setContentHuggingPriority(.defaultLow, for: .horizontal)
        controls.addArrangedSubview(control("chevron.left", "Предыдущая страница", #selector(previous))); controls.addArrangedSubview(pageLabel); controls.addArrangedSubview(control("chevron.right", "Следующая страница", #selector(nextPage)))
        let footer = UIStackView(arrangedSubviews: [track, controls]); footer.axis = .vertical; footer.spacing = 0; footer.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(footer)
        NSLayoutConstraint.activate([pdf.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),pdf.bottomAnchor.constraint(equalTo: footer.topAnchor),pdf.leadingAnchor.constraint(equalTo: view.leadingAnchor),pdf.trailingAnchor.constraint(equalTo: view.trailingAnchor),footer.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),footer.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor, constant: 8),footer.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor, constant: -8),track.heightAnchor.constraint(equalToConstant: 62)])
        track.configure(count: document.pageCount)
        track.onSeek = { [weak self] index in guard let self = self, let page = self.document.page(at: index) else { return }; self.pdf.go(to: page); self.savePage() }
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "Готово", style: .done, target: self, action: #selector(closeReader))
        if let page = document.page(at: UserDefaults.standard.integer(forKey: "book-page-" + key)) { pdf.go(to: page) }
        NotificationCenter.default.addObserver(self, selector: #selector(savePage), name: .PDFViewPageChanged, object: pdf)
        savePage()
    }
    deinit { NotificationCenter.default.removeObserver(self) }
    @objc private func savePage() { if let page = pdf.currentPage { let index = document.index(for: page); UserDefaults.standard.set(index, forKey: "book-page-" + key); pageLabel.text = "\(index + 1) / \(document.pageCount)"; track.setPage(index + 1) } }
    @objc private func closeReader() { savePage(); dismiss(animated: false) }
    @objc private func previous() { pdf.goToPreviousPage(nil) }
    @objc private func nextPage() { pdf.goToNextPage(nil) }
}

final class StudyPageTrack: UIView {
    private let slider = UISlider()
    private var marks: [(Int, UILabel)] = []
    private var count = 1
    var onSeek: ((Int) -> Void)?
    override init(frame: CGRect) { super.init(frame: frame); addSubview(slider); slider.minimumValue = 1; slider.isContinuous = true; slider.accessibilityLabel = "Страница книги"; slider.addTarget(self, action: #selector(seek), for: .valueChanged) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    func configure(count: Int) {
        self.count = max(1, count); slider.maximumValue = Float(max(2, count)); slider.isEnabled = count > 1
        for (_, label) in marks { label.removeFromSuperview() }; marks = []
        for percent in 1...10 { let page = max(1, Int((Double(count) * Double(percent) / 10).rounded())); if marks.contains(where: { $0.0 == page }) { continue }; let label = UILabel(); label.text = "•\n\(page)"; label.numberOfLines = 2; label.textAlignment = .center; label.font = .monospacedDigitSystemFont(ofSize: 9, weight: .regular); label.textColor = .secondaryLabel; addSubview(label); marks.append((page, label)) }; setNeedsLayout()
    }
    override func layoutSubviews() { super.layoutSubviews(); slider.frame = CGRect(x: 12, y: 0, width: max(1,bounds.width - 24), height: 36); let track = slider.trackRect(forBounds: slider.bounds); let first = slider.thumbRect(forBounds: slider.bounds, trackRect: track, value: slider.minimumValue).midX + slider.frame.minX; let last = slider.thumbRect(forBounds: slider.bounds, trackRect: track, value: slider.maximumValue).midX + slider.frame.minX; for (page,label) in marks { let fraction = count <= 1 ? 1 : CGFloat(page - 1) / CGFloat(count - 1); let x = first + (last - first) * fraction; label.frame = CGRect(x: min(max(0,x - 15),bounds.width - 30), y: 33, width: 30, height: 28) } }
    func setPage(_ page: Int) { slider.value = Float(page); slider.accessibilityValue = "\(page) из \(count)" }
    @objc private func seek() { let page = Int(slider.value.rounded()); setPage(page); onSeek?(page - 1) }
}

// WebKit renders Office locally; its print formatter supplies real paginated pages.
// Cache that PDF beside the imported document so later openings are immediate.
final class StudyWordController: UIViewController, WKNavigationDelegate {
    private let url: URL, key: String
    private let web = WKWebView(), spinner = UIActivityIndicatorView(style: .large)
    private var converted = false
    init(url: URL, key: String) { self.url = url; self.key = key; super.init(nibName: nil, bundle: nil) }
    required init?(coder: NSCoder) { fatalError("init(coder:) has not been implemented") }
    override func viewDidLoad() {
        super.viewDidLoad(); view.backgroundColor = .systemBackground
        web.navigationDelegate = self; web.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(web)
        NSLayoutConstraint.activate([web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),web.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),web.leadingAnchor.constraint(equalTo: view.leadingAnchor),web.trailingAnchor.constraint(equalTo: view.trailingAnchor)])
        navigationItem.leftBarButtonItem = UIBarButtonItem(title: "Готово", style: .done, target: self, action: #selector(closeReader))
        spinner.translatesAutoresizingMaskIntoConstraints = false; view.addSubview(spinner); NSLayoutConstraint.activate([spinner.centerXAnchor.constraint(equalTo: view.centerXAnchor),spinner.centerYAnchor.constraint(equalTo: view.centerYAnchor)]); spinner.startAnimating()
    }
    override func viewDidAppear(_ animated: Bool) { super.viewDidAppear(animated); guard !converted else { return }; converted = true; let cache = url.appendingPathExtension("reader.pdf"); if let document = PDFDocument(url: cache) { show(document); return }; web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent()) }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { [weak self] in self?.render() } }
    private func render() {
        let renderer = StudyWordPrintRenderer(); renderer.addPrintFormatter(web.viewPrintFormatter(), startingAtPageAt: 0)
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: renderer.numberOfPages))
        guard renderer.numberOfPages > 0 else { failed(); return }
        let data = NSMutableData(); UIGraphicsBeginPDFContextToData(data, renderer.paperRect, nil)
        for index in 0..<renderer.numberOfPages { UIGraphicsBeginPDFPage(); renderer.drawPage(at: index, in: UIGraphicsGetPDFContextBounds()) }; UIGraphicsEndPDFContext()
        guard let document = PDFDocument(data: data as Data), document.pageCount > 0 else { failed(); return }
        try? (data as Data).write(to: url.appendingPathExtension("reader.pdf"), options: .atomic); show(document)
    }
    private func show(_ document: PDFDocument) { spinner.stopAnimating(); let reader = StudyPDFController(document: document, key: key); reader.title = title; navigationController?.setViewControllers([reader], animated: false) }
    private func failed() { spinner.stopAnimating(); let alert = UIAlertController(title: "Не удалось подготовить страницы", message: "Документ можно просматривать прокруткой на этом экране.", preferredStyle: .alert); alert.addAction(UIAlertAction(title: "Понятно", style: .default)); present(alert, animated: true) }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { failed() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { failed() }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) { decisionHandler(navigationAction.request.url?.isFileURL == true ? .allow : .cancel) }
    @objc private func closeReader() { dismiss(animated: false) }
}

final class StudyWordPrintRenderer: UIPrintPageRenderer {
    override var paperRect: CGRect { CGRect(x: 0, y: 0, width: 595.2, height: 841.8) }
    override var printableRect: CGRect { paperRect.insetBy(dx: 32, dy: 32) }
}
