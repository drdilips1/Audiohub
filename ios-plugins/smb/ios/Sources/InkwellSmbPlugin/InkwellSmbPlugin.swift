import Foundation
import Capacitor
import Network
import AMSMB2

/// Home shares (SMB 2/3: a NAS or a computer's shared folder) on iPhone, with the same calls as
/// the Android InkwellSmb plugin. list() reads a folder; serve() starts a small server on
/// 127.0.0.1 that hands share files to the player, downloads and reader as plain http links
/// with byte ranges, so SMB books work like WebDAV books. Links carry a random token.
@objc(InkwellSmbPlugin)
public class InkwellSmbPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "InkwellSmbPlugin"
    public let jsName = "InkwellSmb"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "list", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "serve", returnType: CAPPluginReturnPromise)
    ]

    struct Cfg { let host, share, user, pass, domain: String; var key: String { "\(host)|\(share)|\(user)|\(domain)" } }

    private static let lock = NSLock()
    private static var open: [String: SMB2Manager] = [:]
    private static var servers: [String: Cfg] = [:]
    private static var listener: NWListener?
    private static var port: UInt16 = 0
    private static let token: String = (0..<12).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined()
    private static let queue = DispatchQueue(label: "inkwell.smb.serve", attributes: .concurrent)

    private static func cfg(_ o: [String: Any]) -> Cfg {
        func s(_ k: String) -> String { (o[k] as? String) ?? "" }
        return Cfg(host: s("host").trimmingCharacters(in: .whitespaces), share: s("share"), user: s("user"), pass: s("pass"), domain: s("domain"))
    }

    /// The share, connected (reused until it fails).
    private static func manager(_ c: Cfg, fresh: Bool = false) async throws -> SMB2Manager {
        lock.lock()
        if fresh { open[c.key] = nil }
        let cached = open[c.key]
        lock.unlock()
        if let m = cached { return m }
        guard let url = URL(string: "smb://\(c.host)") else { throw err("Check the computer's address") }
        let cred = c.user.isEmpty ? nil : URLCredential(user: c.user, password: c.pass, persistence: .forSession)
        guard let m = SMB2Manager(url: url, domain: c.domain, credential: cred) else { throw err("Check the computer's address") }
        try await m.connectShare(name: c.share)
        lock.lock()
        open[c.key] = m
        lock.unlock()
        return m
    }

    private static func err(_ m: String) -> NSError { NSError(domain: "InkwellSmb", code: 1, userInfo: [NSLocalizedDescriptionKey: m]) }

    private static func nice(_ e: Error) -> String {
        let m = (e as NSError).localizedDescription
        let l = m.lowercased()
        if l.contains("logon") || l.contains("access denied") || l.contains("permission") || l.contains("authentication") { return "The share refused the sign-in — check the username and password" }
        if l.contains("bad_network_name") || l.contains("bad network name") { return "No shared folder with that name on this computer" }
        if l.contains("not found") || l.contains("no such file") { return "That folder isn't on the share" }
        if l.contains("timed out") || l.contains("connect") || l.contains("host") { return "The computer didn't answer — are you on its Wi-Fi (or Tailscale)?" }
        return "Couldn't open the share: \(m)"
    }

    private static func smbPath(_ p: String) -> String {
        "/" + p.split(separator: "/").joined(separator: "/")
    }

    @objc func list(_ call: CAPPluginCall) {
        let c = Self.cfg(call.options as? [String: Any] ?? [:])
        let path = Self.smbPath(call.getString("path") ?? "")
        Task {
            do {
                var items: [[URLResourceKey: Any]]
                do {
                    items = try await Self.manager(c).contentsOfDirectory(atPath: path)
                } catch {
                    items = try await Self.manager(c, fresh: true).contentsOfDirectory(atPath: path)
                }
                let out: [[String: Any]] = items.compactMap { it in
                    guard let name = it[.nameKey] as? String, !name.hasPrefix("."), name != "..", name != "." else { return nil }
                    let dir = (it[.isDirectoryKey] as? Bool) ?? false
                    let size = (it[.fileSizeKey] as? NSNumber)?.int64Value ?? 0
                    return ["name": name, "dir": dir, "size": dir ? 0 : size]
                }
                call.resolve(["items": out])
            } catch {
                call.reject(Self.nice(error))
            }
        }
    }

    @objc func serve(_ call: CAPPluginCall) {
        let list = call.getArray("servers") as? [[String: Any]] ?? []
        Self.lock.lock()
        Self.servers = [:]
        for s in list { if let id = s["id"] as? String { Self.servers[id] = Self.cfg(s) } }
        Self.lock.unlock()
        Self.start { port in
            if let port = port { call.resolve(["base": "http://127.0.0.1:\(port)/\(Self.token)"]) }
            else { call.reject("Couldn't start the home-share player") }
        }
    }

    private static func start(_ done: @escaping (UInt16?) -> Void) {
        lock.lock()
        if listener != nil, port != 0 { let p = port; lock.unlock(); done(p); return }
        lock.unlock()
        do {
            let params = NWParameters.tcp
            params.requiredLocalEndpoint = NWEndpoint.hostPort(host: "127.0.0.1", port: .any)
            let l = try NWListener(using: params)
            var answered = false
            l.stateUpdateHandler = { st in
                switch st {
                case .ready:
                    lock.lock(); port = l.port?.rawValue ?? 0; let p = port; lock.unlock()
                    if !answered { answered = true; done(p) }
                case .failed, .cancelled:
                    lock.lock(); listener = nil; port = 0; lock.unlock()
                    if !answered { answered = true; done(nil) }
                default: break
                }
            }
            l.newConnectionHandler = { conn in
                conn.start(queue: queue)
                readHead(conn, Data())
            }
            lock.lock(); listener = l; lock.unlock()
            l.start(queue: queue)
        } catch {
            done(nil)
        }
    }

    private static func readHead(_ conn: NWConnection, _ sofar: Data) {
        conn.receive(minimumIncompleteLength: 1, maximumLength: 16384) { data, _, complete, error in
            var buf = sofar
            if let d = data { buf.append(d) }
            if let r = buf.range(of: Data("\r\n\r\n".utf8)) {
                let head = String(decoding: buf[..<r.lowerBound], as: UTF8.self)
                Task { await answer(conn, head) }
            } else if error != nil || complete || buf.count > 65536 {
                conn.cancel()
            } else {
                readHead(conn, buf)
            }
        }
    }

    private static func send(_ conn: NWConnection, _ data: Data) async -> Bool {
        await withCheckedContinuation { cont in
            conn.send(content: data, completion: .contentProcessed { e in cont.resume(returning: e == nil) })
        }
    }

    private static func status(_ conn: NWConnection, _ line: String) async {
        _ = await send(conn, Data("HTTP/1.1 \(line)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8))
        conn.cancel()
    }

    private static let types: [String: String] = [
        "mp3": "audio/mpeg", "m4b": "audio/mp4", "m4a": "audio/mp4", "mp4": "audio/mp4", "aac": "audio/aac",
        "flac": "audio/flac", "ogg": "audio/ogg", "oga": "audio/ogg", "opus": "audio/ogg", "wav": "audio/wav",
        "mka": "audio/x-matroska", "epub": "application/epub+zip", "pdf": "application/pdf"
    ]

    /// GET/HEAD /token/<server id>/<path> with an optional Range: bytes=a-b.
    private static func answer(_ conn: NWConnection, _ head: String) async {
        let lines = head.components(separatedBy: "\r\n")
        let req = (lines.first ?? "").split(separator: " ").map(String.init)
        guard req.count >= 2, req[0] == "GET" || req[0] == "HEAD" else { return await status(conn, "405 Method Not Allowed") }
        var range: String?
        for l in lines.dropFirst() where l.lowercased().hasPrefix("range:") { range = l.dropFirst(6).trimmingCharacters(in: .whitespaces) }
        let rawPath = req[1].split(separator: "?").first.map(String.init) ?? ""
        // token, server id, path…
        let segs = rawPath.split(separator: "/", omittingEmptySubsequences: true).map(String.init)
        guard segs.count >= 3, segs[0] == token else { return await status(conn, "403 Forbidden") }
        let id = segs[1].removingPercentEncoding ?? segs[1]
        lock.lock(); let c = servers[id]; lock.unlock()
        guard let c = c else { return await status(conn, "404 Not Found") }
        let path = "/" + segs[2...].map { $0.removingPercentEncoding ?? $0 }.joined(separator: "/")

        var m: SMB2Manager
        var size: Int64 = 0
        do {
            do {
                m = try await manager(c)
                size = try await fileSize(m, path)
            } catch {
                m = try await manager(c, fresh: true)
                size = try await fileSize(m, path)
            }
        } catch {
            return await status(conn, "404 Not Found")
        }
        var from: Int64 = 0, to: Int64 = max(0, size - 1)
        var partial = false
        if let r = range, r.hasPrefix("bytes=") {
            let spec = String(r.dropFirst(6).split(separator: ",").first ?? "").trimmingCharacters(in: .whitespaces)
            let ab = spec.split(separator: "-", omittingEmptySubsequences: false).map(String.init)
            if ab.count == 2 {
                if ab[0].isEmpty, let n = Int64(ab[1]) { from = max(0, size - n); partial = true }
                else if let a = Int64(ab[0]) { from = a; if let b = Int64(ab[1]) { to = min(size - 1, b) }; partial = true }
            }
            if from >= size && size > 0 {
                _ = await send(conn, Data("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */\(size)\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".utf8))
                conn.cancel(); return
            }
        }
        let ext = (path as NSString).pathExtension.lowercased()
        let len = max(0, to - from + 1)
        var h = partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n"
        h += "Content-Type: \(types[ext] ?? "application/octet-stream")\r\nAccept-Ranges: bytes\r\nContent-Length: \(len)\r\n"
        if partial { h += "Content-Range: bytes \(from)-\(to)/\(size)\r\n" }
        h += "Connection: close\r\n\r\n"
        guard await send(conn, Data(h.utf8)), req[0] == "GET", len > 0 else { conn.cancel(); return }
        // 1 MB at a time, sent before the next is read (AMSMB2's stream would buffer the whole file).
        var pos = from
        while pos <= to {
            let end = min(to + 1, pos + 1_048_576)
            guard let chunk = try? await m.contents(atPath: path, range: pos..<end, progress: nil), !chunk.isEmpty else { break }
            if !(await send(conn, chunk)) { break } // the player closed the link (a seek)
            pos += Int64(chunk.count)
        }
        conn.cancel()
    }

    private static func fileSize(_ m: SMB2Manager, _ path: String) async throws -> Int64 {
        let a = try await m.attributesOfItem(atPath: path)
        return (a[.fileSizeKey] as? NSNumber)?.int64Value ?? 0
    }
}
