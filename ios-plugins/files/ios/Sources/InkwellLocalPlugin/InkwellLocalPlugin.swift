import Foundation
import Capacitor
import UIKit
import AVFoundation
import PDFKit
import UniformTypeIdentifiers

/// Your own audiobooks and ebooks on iPhone, with the same calls as the Android plugin, so the
/// app's "On this phone" code works as it is.
///
/// iPhone apps can't be handed a folder to read whenever they like, so the books live in the
/// app's own folder, which the Files app shows as On My iPhone → AudioYam (the build turns that
/// on). Put books there from the Files app, a computer or AirDrop — or tap Add folder / Add files
/// in the app: what you choose is copied in. Scanning reads that folder: a folder per book
/// ("Author/Title/01.mp3"), loose files one book each, EPUB / PDF as ebooks.
@objc(InkwellLocalPlugin)
public class InkwellLocalPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    public let identifier = "InkwellLocalPlugin"
    public let jsName = "InkwellLocal"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "pickFolder", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "scan", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cover", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "pickBook", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "incoming", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "removeIncoming", returnType: CAPPluginReturnPromise)
    ]

    // "mp4": audiobooks packed as AAC in an .mp4 (they were copied in but never listed).
    private static let audio: Set<String> = ["mp3", "m4b", "m4a", "aac", "flac", "ogg", "oga", "opus", "wav", "wma", "mka", "mp4"]
    private static let ebook: Set<String> = ["epub", "pdf", "cbz", "cbr"]
    private static let image: Set<String> = ["jpg", "jpeg", "png", "webp"]
    private static let maxFiles = 20000

    /// The picker that's open: what was asked for, and the call to answer. `audioCopy`: the
    /// fallback picker for audio files (iOS's own copies), after a folder couldn't be read.
    private var picking: (call: CAPPluginCall, books: Bool, audioCopy: Bool)?

    private static var audioTypes: [UTType] {
        var types: [UTType] = [.audio, .mp3, .mpeg4Audio, .mpeg4Movie]
        if let m4b = UTType(filenameExtension: "m4b") { types.append(m4b) }
        return types
    }

    private var documents: URL {
        FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
    }

    // MARK: choosing what to add

    /// Add folder: choose folders or audio files (copied into the AudioYam folder). Always
    /// answers with the AudioYam folder itself — the one the app reads — even if you only
    /// close the picker (books may already be there from the Files app).
    @objc func pickFolder(_ call: CAPPluginCall) {
        // .mpeg4Movie: an .mp4 audiobook (it was greyed out in the picker).
        present([.folder] + Self.audioTypes, call: call, books: false)
    }

    /// Add files: EPUB / PDF ebooks and CBZ comics, copied in. Answers { books: [{ path, name, format, size }] }.
    @objc func pickBook(_ call: CAPPluginCall) {
        var types: [UTType] = [.pdf]
        if let epub = UTType(filenameExtension: "epub") { types.append(epub) }
        if let cbz = UTType(filenameExtension: "cbz") { types.append(cbz) }
        if let cbr = UTType(filenameExtension: "cbr") { types.append(cbr) }
        present(types, call: call, books: true)
    }

    private func present(_ types: [UTType], call: CAPPluginCall, books: Bool, audioCopy: Bool = false) {
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else {
                call.reject("The picker can't open right now")
                return
            }
            // Ebooks: iOS hands over its own copy, which needs no file access from us — this also
            // works when the app runs inside LiveContainer, where opening the picked file in place
            // can fail. Folders can only be picked in place, so Add folder keeps that.
            // The audio fallback asks for copies too, for the same reason.
            let picker = UIDocumentPickerViewController(forOpeningContentTypes: types, asCopy: books || audioCopy)
            picker.allowsMultipleSelection = true
            picker.delegate = self
            self.picking = (call, books, audioCopy)
            vc.present(picker, animated: true)
        }
    }

    public func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        guard let open = picking else { return }
        picking = nil
        let call = open.call, books = open.books
        if open.audioCopy {
            DispatchQueue.global(qos: .userInitiated).async { self.addAsOneBook(urls, call: call) }
            return
        }
        // Copying a long audiobook takes a while: off the main thread.
        DispatchQueue.global(qos: .userInitiated).async {
            let into = books ? self.documents.appendingPathComponent("Ebooks", isDirectory: true) : self.documents
            try? FileManager.default.createDirectory(at: into, withIntermediateDirectories: true)
            var added: [[String: Any]] = []
            var failed = ""
            var unreadableFolder = false
            for url in urls {
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                // A folder this app can't look inside (typical inside LiveContainer): offered the
                // files themselves instead (below), which iOS hands over as copies.
                if !books && url.hasDirectoryPath && (try? FileManager.default.contentsOfDirectory(at: url, includingPropertiesForKeys: nil)) == nil {
                    unreadableFolder = true
                    continue
                }
                let target = self.freeName(in: into, for: url.lastPathComponent)
                do {
                    try self.copyCoordinated(url, to: target)
                    // iOS's own copy (Add files) sits in our temporary folder: drop it.
                    if books { try? FileManager.default.removeItem(at: url) }
                    let ext = target.pathExtension.lowercased()
                    added.append([
                        "path": target.path,
                        "name": target.lastPathComponent,
                        "format": ext == "pdf" ? "PDF" : ext == "cbz" ? "CBZ" : ext == "cbr" ? "CBR" : "EPUB",
                        "size": self.size(of: target)
                    ])
                } catch {
                    if !books && url.hasDirectoryPath { unreadableFolder = true; continue }
                    failed = "Couldn't copy \(url.lastPathComponent): \(error.localizedDescription)"
                    // No access to the picked item: typical when the app runs inside LiveContainer.
                    if !scoped {
                        failed += ". If Audiohub runs inside LiveContainer, turn on Fix File Picker for it in LiveContainer's app settings, or put the books in Audiohub's folder from the Files app."
                    }
                }
            }
            if books {
                if added.isEmpty && !failed.isEmpty { call.reject(failed) } else { call.resolve(["books": added]) }
            } else if unreadableFolder {
                self.offerFiles(call: call, added: added.count)
            } else {
                // How many were copied in, and why one wasn't (it used to fail without a word).
                var answer = self.folderAnswer()
                answer["added"] = added.count
                if !failed.isEmpty { answer["failed"] = failed }
                call.resolve(answer)
            }
        }
    }

    // MARK: LiveContainer fallback: the files instead of the folder

    /// The picked folder can't be read: say how to pick its files, and open the picker for them.
    private func offerFiles(call: CAPPluginCall, added: Int) {
        DispatchQueue.main.async {
            guard let vc = self.bridge?.viewController else {
                var answer = self.folderAnswer()
                answer["added"] = added
                call.resolve(answer)
                return
            }
            let alert = UIAlertController(
                title: "This folder can't be opened here",
                message: "Open the folder, tap Select, then Select All.",
                preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Not now", style: .cancel) { _ in
                var answer = self.folderAnswer()
                answer["added"] = added
                answer["failed"] = "That folder can't be opened here — use Choose files and pick the audio files inside it."
                call.resolve(answer)
            })
            alert.addAction(UIAlertAction(title: "Choose files", style: .default) { _ in
                self.present(Self.audioTypes, call: call, books: false, audioCopy: true)
            })
            vc.present(alert, animated: true)
        }
    }

    /// Audio files picked as copies: one book folder, named from the album tag, else the shared
    /// start of the file names ("Dune 01.mp3", "Dune 02.mp3" → "Dune").
    private func addAsOneBook(_ urls: [URL], call: CAPPluginCall) {
        let files = urls.sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
        var answer = folderAnswer()
        guard !files.isEmpty else { answer["added"] = 0; call.resolve(answer); return }
        let name = Self.bookName(files)
        let dir = freeName(in: documents, for: name)
        var added = 0
        var failed = ""
        do {
            try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
            for url in files {
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                let target = freeName(in: dir, for: url.lastPathComponent)
                do {
                    // iOS's own copy, in our temporary folder: moved, not copied again.
                    do { try FileManager.default.moveItem(at: url, to: target) } catch { try copyCoordinated(url, to: target) }
                    added += 1
                } catch {
                    failed = "Couldn't copy \(url.lastPathComponent): \(error.localizedDescription)"
                }
            }
        } catch {
            failed = "Couldn't make the book's folder: \(error.localizedDescription)"
        }
        if added == 0 { try? FileManager.default.removeItem(at: dir) }
        answer["added"] = added
        answer["book"] = dir.lastPathComponent
        if !failed.isEmpty { answer["failed"] = failed }
        call.resolve(answer)
    }

    private static func bookName(_ files: [URL]) -> String {
        let bad = CharacterSet(charactersIn: "/\\:*?\"<>|")
        let clean = { (s: String) in s.components(separatedBy: bad).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines) }
        let asset = AVURLAsset(url: files[0])
        if let album = AVMetadataItem.metadataItems(from: asset.commonMetadata, filteredByIdentifier: .commonIdentifierAlbumName).first?.stringValue {
            let a = clean(album)
            if !a.isEmpty { return String(a.prefix(120)) }
        }
        let names = files.map { $0.deletingPathExtension().lastPathComponent }
        var prefix = names[0]
        for n in names.dropFirst() {
            while !prefix.isEmpty && !n.hasPrefix(prefix) { prefix.removeLast() }
        }
        // "Dune - 0" → "Dune": trailing numbers, spaces and separators go.
        let tail = CharacterSet.decimalDigits.union(.whitespaces).union(CharacterSet(charactersIn: "-_.,([#"))
        while let last = prefix.unicodeScalars.last, tail.contains(last) { prefix.removeLast() }
        let p = clean(prefix)
        if p.count >= 3 { return String(p.prefix(120)) }
        return names.count == 1 ? String(clean(names[0]).prefix(120)) : "Imported book"
    }

    /// A file (or folder) from iCloud Drive or another provider may not be on the phone yet: a
    /// coordinated read has iOS fetch it first, then it's copied. A plain copy of such a file could
    /// hang ("import keeps spinning" — reported on Reddit).
    private func copyCoordinated(_ url: URL, to target: URL) throws {
        var coordError: NSError?
        var copyError: Error?
        NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordError) { readable in
            do {
                try FileManager.default.copyItem(at: readable, to: target)
            } catch {
                copyError = error
            }
        }
        if let e = coordError { throw e }
        if let e = copyError { throw e }
    }

    public func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        guard let open = picking else { return }
        picking = nil
        let call = open.call, books = open.books
        if books { call.reject("cancelled") } else { call.resolve(folderAnswer()) }
    }

    private func folderAnswer() -> [String: Any] {
        ["uri": documents.absoluteString, "name": "AudioYam folder (Files app)"]
    }

    /// "Book.mp3" taken already: "Book 2.mp3".
    private func freeName(in dir: URL, for name: String) -> URL {
        var url = dir.appendingPathComponent(name)
        let base = url.deletingPathExtension().lastPathComponent
        let ext = url.pathExtension
        var n = 2
        while FileManager.default.fileExists(atPath: url.path) {
            url = dir.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
            n += 1
        }
        return url
    }

    private func size(of url: URL) -> Int {
        (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
    }

    // MARK: reading the folder

    /// { files: [{ uri, name, dir, size }], covers: [{ uri, dir }] } — as the Android plugin.
    @objc func scan(_ call: CAPPluginCall) {
        let given = call.getString("uri") ?? ""
        // The folder saved before an app update has moved: read today’s AudioYam folder.
        let saved = URL(string: given).flatMap { $0.isFileURL ? $0 : nil }
        let root = saved.flatMap { FileManager.default.fileExists(atPath: $0.path) ? $0 : nil } ?? documents
        DispatchQueue.global(qos: .userInitiated).async {
            var files: [[String: Any]] = []
            var covers: [[String: Any]] = []
            let keys: [URLResourceKey] = [.isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
            let walker = FileManager.default.enumerator(at: root, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles, .skipsPackageDescendants])
            let rootPath = root.standardizedFileURL.path
            while let url = walker?.nextObject() as? URL {
                if files.count >= Self.maxFiles { break }
                let values = try? url.resourceValues(forKeys: Set(keys))
                if values?.isDirectory == true {
                    if url.lastPathComponent == ".Trash" { walker?.skipDescendants() }
                    // The app's own downloads (AudioYam → AudioYam downloads) are listed as downloads,
                    // not again as your own books. (Not a folder named just "Downloads": that's
                    // often Safari's, copied in with your audiobooks.)
                    if url.lastPathComponent == "AudioYam downloads" && url.deletingLastPathComponent().standardizedFileURL.path == self.documents.standardizedFileURL.path {
                        walker?.skipDescendants()
                    }
                    continue
                }
                let ext = url.pathExtension.lowercased()
                var dir = url.deletingLastPathComponent().standardizedFileURL.path
                dir = dir.hasPrefix(rootPath) ? String(dir.dropFirst(rootPath.count)) : dir
                dir = dir.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
                if Self.audio.contains(ext) || Self.ebook.contains(ext) {
                    files.append(["uri": url.absoluteString, "name": url.lastPathComponent, "dir": dir, "size": values?.fileSize ?? 0, "modified": Int((values?.contentModificationDate?.timeIntervalSince1970 ?? 0) * 1000)])
                } else if Self.image.contains(ext) {
                    covers.append(["uri": url.absoluteString, "dir": dir])
                }
            }
            call.resolve(["files": files, "covers": covers])
        }
    }

    // MARK: covers

    /// A small JPEG cover in the app's caches: the folder's image, else the art inside the
    /// audio file, else an ebook's cover (sent as data) or a PDF's first page. { path } ("" = none).
    @objc func cover(_ call: CAPPluginCall) {
        let image = call.getString("image") ?? ""
        let audio = call.getString("audio") ?? ""
        let pdf = call.getString("pdf") ?? ""
        let data = call.getString("data") ?? ""
        let key = (call.getString("key") ?? "cover").replacingOccurrences(of: "[^A-Za-z0-9_-]", with: "_", options: .regularExpression)
        DispatchQueue.global(qos: .utility).async {
            let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("local-covers", isDirectory: true)
            try? FileManager.default.createDirectory(at: caches, withIntermediateDirectories: true)
            let out = caches.appendingPathComponent(key + ".jpg")
            if FileManager.default.fileExists(atPath: out.path) {
                call.resolve(["path": out.path])
                return
            }
            var picture: UIImage?
            if !image.isEmpty, let url = Self.fileURL(image) { picture = UIImage(contentsOfFile: url.path) }
            if picture == nil, !audio.isEmpty, let url = Self.fileURL(audio) {
                let asset = AVURLAsset(url: url)
                for item in asset.commonMetadata where item.commonKey == .commonKeyArtwork {
                    if let d = item.dataValue, let img = UIImage(data: d) { picture = img; break }
                }
            }
            if picture == nil, !data.isEmpty, let d = Data(base64Encoded: data, options: .ignoreUnknownCharacters) { picture = UIImage(data: d) }
            if picture == nil, !pdf.isEmpty, let url = Self.fileURL(pdf), let doc = PDFDocument(url: url), let page = doc.page(at: 0) {
                picture = page.thumbnail(of: CGSize(width: 500, height: 700), for: .mediaBox)
            }
            guard let img = picture, let jpeg = Self.small(img).jpegData(compressionQuality: 0.85) else {
                call.resolve(["path": ""])
                return
            }
            do {
                try jpeg.write(to: out)
                call.resolve(["path": out.path])
            } catch {
                call.resolve(["path": ""])
            }
        }
    }

    /// At most ~500 px wide, so covers stay small.
    private static func small(_ img: UIImage) -> UIImage {
        let w = img.size.width
        guard w > 500 else { return img }
        let size = CGSize(width: 500, height: img.size.height * 500 / w)
        return UIGraphicsImageRenderer(size: size).image { _ in img.draw(in: CGRect(origin: .zero, size: size)) }
    }

    /// "file:///…" or a plain path.
    private static func fileURL(_ s: String) -> URL? {
        if s.hasPrefix("file:") { return URL(string: s) }
        if s.hasPrefix("/") { return URL(fileURLWithPath: s) }
        return nil
    }

    // MARK: ebooks opened with AudioYam (not on iPhone yet)

    @objc func incoming(_ call: CAPPluginCall) {
        call.resolve([:])
    }

    /// Remove a copy that was added (Add files).
    @objc func removeIncoming(_ call: CAPPluginCall) {
        if let path = call.getString("path"), path.hasPrefix(documents.path) {
            try? FileManager.default.removeItem(atPath: path)
        }
        call.resolve()
    }
}
