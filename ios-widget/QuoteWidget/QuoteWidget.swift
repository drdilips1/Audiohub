import WidgetKit
import SwiftUI
#if canImport(AppIntents)
import AppIntents
#endif

// "Quote of the day" on the iPhone home screen (and Lock Screen): a quote from your highlights on
// warm paper with a ribbon in the highlight's colour, the book's cover beside it (medium size),
// Share (opens the app's share sheet) and Another quote (iOS 17) buttons. The app writes the
// quotes and settings into the app group (InkwellPlayerPlugin.setQuotes); the same as Android's
// QuoteWidget.java. Added to the generated Xcode project by ios-widget/add-widget.rb.

enum QuoteStore {
    /// The app group: AltStore renames it and lists the new name as ALTAppGroups.
    static var group: String {
        if let g = (Bundle.main.object(forInfoDictionaryKey: "ALTAppGroups") as? [String])?.first { return g }
        let appURL = Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
        if let b = Bundle(url: appURL), let g = (b.object(forInfoDictionaryKey: "ALTAppGroups") as? [String])?.first { return g }
        return "group.app.audiohub.player"
    }
    static var defaults: UserDefaults? { UserDefaults(suiteName: group) }

    static func quotes() -> [[String: Any]] {
        guard let d = defaults?.data(forKey: "quotes"), let a = try? JSONSerialization.jsonObject(with: d) as? [[String: Any]] else { return [] }
        return a
    }
    static func opts() -> [String: Any] {
        guard let d = defaults?.data(forKey: "opts"), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return [:] }
        return o
    }
    static func period(_ opts: [String: Any]) -> Double {
        switch opts["every"] as? String { case "1h": return 3600; case "3h": return 10800; default: return 86400 }
    }
    /// The quote for `date`: the same all day (or 3 hours, or hour), moved on by Another quote.
    static func current(at date: Date, opts: [String: Any]) -> [String: Any]? {
        let a = quotes()
        if a.isEmpty { return nil }
        let local = date.timeIntervalSince1970 + Double(TimeZone.current.secondsFromGMT(for: date))
        let slot = Int(local / period(opts)) + (defaults?.integer(forKey: "skip") ?? 0)
        return a[((slot % a.count) + a.count) % a.count]
    }
    /// When the next quote is due.
    static func nextChange(after date: Date, opts: [String: Any]) -> Date {
        let p = period(opts)
        let off = Double(TimeZone.current.secondsFromGMT(for: date))
        let local = date.timeIntervalSince1970 + off
        return Date(timeIntervalSince1970: (floor(local / p) + 1) * p - off + 1)
    }
}

struct QuoteEntry: TimelineEntry {
    let date: Date
    let quote: [String: Any]?
    let opts: [String: Any]
    let cover: UIImage?
}

struct QuoteProvider: TimelineProvider {
    func placeholder(in context: Context) -> QuoteEntry {
        QuoteEntry(date: Date(), quote: ["t": "What do we live for, if it is not to make life less difficult to each other?", "title": "Middlemarch", "author": "George Eliot", "c": "#E8C35A"], opts: [:], cover: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (QuoteEntry) -> Void) {
        let opts = QuoteStore.opts()
        let q = QuoteStore.current(at: Date(), opts: opts)
        completion(q == nil && context.isPreview ? placeholder(in: context) : QuoteEntry(date: Date(), quote: q, opts: opts, cover: nil))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<QuoteEntry>) -> Void) {
        let now = Date()
        let opts = QuoteStore.opts()
        let q = QuoteStore.current(at: now, opts: opts)
        let next = QuoteStore.nextChange(after: now, opts: opts)
        let done: (UIImage?) -> Void = { img in
            completion(Timeline(entries: [QuoteEntry(date: now, quote: q, opts: opts, cover: img)], policy: .after(next)))
        }
        guard context.family != .systemSmall, let s = q?["cover"] as? String, let url = URL(string: s), s.hasPrefix("http") else { return done(nil) }
        var req = URLRequest(url: url)
        req.timeoutInterval = 8
        URLSession.shared.dataTask(with: req) { data, _, _ in
            done(data.flatMap { UIImage(data: $0) }.map { shrink($0) })
        }.resume()
    }

    /// Widgets have little memory: keep the cover small.
    private func shrink(_ img: UIImage) -> UIImage {
        let size = CGSize(width: 120, height: 180)
        return UIGraphicsImageRenderer(size: size).image { _ in
            let scale = max(size.width / img.size.width, size.height / img.size.height)
            let w = img.size.width * scale, h = img.size.height * scale
            img.draw(in: CGRect(x: (size.width - w) / 2, y: (size.height - h) / 2, width: w, height: h))
        }
    }
}

#if canImport(AppIntents)
@available(iOS 17.0, *)
struct NextQuoteIntent: AppIntent {
    static var title: LocalizedStringResource = "Another quote"
    func perform() async throws -> some IntentResult {
        let d = QuoteStore.defaults
        d?.set((d?.integer(forKey: "skip") ?? 0) + 1, forKey: "skip")
        return .result()
    }
}
#endif

private let paper = Color(red: 0.98, green: 0.965, blue: 0.925)
private let ink = Color(red: 0.17, green: 0.157, blue: 0.133)
private let gold = Color(red: 0.72, green: 0.565, blue: 0.184)
private let muted = Color(red: 0.42, green: 0.39, blue: 0.345)

private func hexColor(_ s: String?) -> Color {
    guard let s = s, s.count == 7, s.hasPrefix("#"), let v = Int(s.dropFirst(), radix: 16) else { return Color(red: 0.91, green: 0.765, blue: 0.353) }
    return Color(red: Double((v >> 16) & 255) / 255, green: Double((v >> 8) & 255) / 255, blue: Double(v & 255) / 255)
}

struct Ribbon: Shape {
    func path(in r: CGRect) -> Path {
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.minY))
        p.addLine(to: CGPoint(x: r.maxX, y: r.maxY))
        p.addLine(to: CGPoint(x: r.midX, y: r.maxY - r.height * 0.22))
        p.addLine(to: CGPoint(x: r.minX, y: r.maxY))
        p.closeSubpath()
        return p
    }
}

struct QuoteView: View {
    @Environment(\.widgetFamily) var family
    let entry: QuoteEntry

    private var q: [String: Any]? { entry.quote }
    private var text: String { (q?["t"] as? String) ?? "Highlight a passage in any ebook — your quotes show here, a new one each day." }
    private var title: String { (q?["title"] as? String) ?? "Quote of the day" }
    private var author: String { (q?["author"] as? String) ?? "" }
    private var link: URL? {
        guard let uid = q?["uid"] as? String, let id = q?["id"] as? String else { return URL(string: "audiohub://quote") }
        let enc = { (s: String) in s.addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? s }
        return URL(string: "audiohub://quote/\(enc(uid))/\(enc(id))")
    }
    private var size: CGFloat {
        let s = entry.opts["size"] as? String
        if family == .systemSmall { return s == "s" ? 12 : s == "l" ? 15 : 13 }
        return s == "s" ? 13 : s == "l" ? 17 : 15
    }
    private var buttons: Bool { (entry.opts["buttons"] as? Bool ?? true) && q != nil }

    var body: some View {
        content.widgetURL(link)
    }

    @ViewBuilder private var content: some View {
        if family == .systemSmall {
            VStack(alignment: .leading, spacing: 2) {
                Text("“").font(.system(size: 34, design: .serif)).foregroundColor(gold).frame(height: 18, alignment: .top)
                Text(text).font(.system(size: size, design: .serif)).italic().foregroundColor(ink).lineSpacing(1).lineLimit(5)
                Spacer(minLength: 2)
                Text(title).font(.system(size: 11)).foregroundColor(muted).lineLimit(1)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .overlay(ribbon(width: 14, height: 36, trailing: 4), alignment: .topTrailing)
            .paperBackground(paper)
        } else if family == .systemMedium {
            HStack(alignment: .top, spacing: 12) {
                if let img = entry.cover {
                    Image(uiImage: img).resizable().aspectRatio(contentMode: .fill)
                        .frame(width: 60, height: 90).clipShape(RoundedRectangle(cornerRadius: 4))
                        .shadow(color: .black.opacity(0.2), radius: 4, y: 3)
                }
                VStack(alignment: .leading, spacing: 2) {
                    Text("“").font(.system(size: 38, design: .serif)).foregroundColor(gold).frame(height: 20, alignment: .top)
                    Text(text).font(.system(size: size, design: .serif)).italic().foregroundColor(ink).lineSpacing(1.5).lineLimit(size > 16 ? 4 : 5)
                    Spacer(minLength: 2)
                    HStack(spacing: 4) {
                        Text(author.isEmpty ? title : "\(title) · \(author)").font(.system(size: 11)).foregroundColor(muted).lineLimit(1)
                        Spacer(minLength: 4)
                        if buttons { actions }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .overlay(ribbon(width: 18, height: 46, trailing: 14), alignment: .topTrailing)
            .paperBackground(paper)
        } else {
            VStack(alignment: .leading, spacing: 1) {
                Text("“\(text)”").font(.system(size: 13, design: .serif)).italic().lineLimit(3)
                Text(title).font(.system(size: 10)).lineLimit(1).opacity(0.7)
            }
            .paperBackground(nil)
        }
    }

    @ViewBuilder private var actions: some View {
        if let share = link.flatMap({ URL(string: $0.absoluteString + "?share=1") }) {
            Link(destination: share) {
                Image(systemName: "square.and.arrow.up").font(.system(size: 15)).foregroundColor(muted).frame(width: 32, height: 32)
            }
            .accessibilityLabel("Share this quote")
        }
        #if canImport(AppIntents)
        if #available(iOSApplicationExtension 17.0, *) {
            Button(intent: NextQuoteIntent()) {
                Image(systemName: "arrow.clockwise").font(.system(size: 15)).foregroundColor(muted).frame(width: 32, height: 32)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Another quote")
        }
        #endif
    }

    private func ribbon(width: CGFloat, height: CGFloat, trailing: CGFloat) -> some View {
        Ribbon().fill(hexColor(q?["c"] as? String)).frame(width: width, height: height)
            .padding(.trailing, trailing).offset(y: family == .systemSmall || family == .systemMedium ? -16 : 0)
    }
}

extension View {
    /// The widget's paper (iOS 17 draws it edge to edge itself; older ones need the padding).
    @ViewBuilder func paperBackground(_ c: Color?) -> some View {
        if #available(iOSApplicationExtension 17.0, *) {
            self.containerBackground(for: .widget) { c ?? Color.clear }
        } else if let c = c {
            self.padding(16).background(c)
        } else {
            self
        }
    }
}

@main
struct QuoteOfTheDay: Widget {
    private var families: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) { return [.systemSmall, .systemMedium, .accessoryRectangular] }
        return [.systemSmall, .systemMedium]
    }

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "QuoteWidget", provider: QuoteProvider()) { entry in
            QuoteView(entry: entry)
        }
        .configurationDisplayName("Quote of the day")
        .description("A passage from your highlights, a new one each day.")
        .supportedFamilies(families)
    }
}
