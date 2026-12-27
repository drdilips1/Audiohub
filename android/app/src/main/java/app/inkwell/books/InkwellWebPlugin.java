package app.inkwell.books;

import android.content.Intent;
import android.net.Uri;
import android.widget.Toast;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Opens a page in the in-app browser (InkwellWebActivity). */
@CapacitorPlugin(name = "InkwellWeb")
public class InkwellWebPlugin extends Plugin {

    private static InkwellWebPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    // The comic reader's volume buttons: on while a comic is open and the setting is on.
    private static volatile boolean volumeKeys = false;
    static boolean wantsVolumeKeys() {
        return volumeKeys;
    }
    static void volumeKey(String dir) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("dir", dir);
        instance.notifyListeners("volumeKey", o);
    }

    /** Volume buttons turn the comic's pages ({ on: true }) or go back to changing the volume. */
    @PluginMethod
    public void volumeKeys(PluginCall call) {
        volumeKeys = call.getBoolean("on", false);
        call.resolve();
    }

    /** Lock the screen while reading: { mode: 'portrait' | 'landscape' | 'auto' }. */
    @PluginMethod
    public void orientation(PluginCall call) {
        String mode = call.getString("mode", "auto");
        int o = "portrait".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT
            : "landscape".equals(mode) ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
        getActivity().runOnUiThread(() -> getActivity().setRequestedOrientation(o));
        call.resolve();
    }

    /** A .torrent or magnet caught in the in-app browser, handed to the app's JavaScript. */
    static void captured(JSObject data) {
        if (instance != null) instance.notifyListeners("captured", data, true);
    }

    /**
     * A request looked up through DNS over HTTPS (DohClient): MangaDex, or any host with Secure DNS on. { url, method, headers, body } → { status, type, text }.
     */
    @PluginMethod
    public void dohRequest(PluginCall call) {
        String url = call.getString("url", "");
        String method = call.getString("method", "GET").toUpperCase(java.util.Locale.ROOT);
        String body = call.getString("body", null);
        JSObject hs = call.getObject("headers", new JSObject());
        okhttp3.HttpUrl u = okhttp3.HttpUrl.parse(url);
        if (u == null) {
            call.reject("Bad address");
            return;
        }
        new Thread(() -> {
            try {
                okhttp3.Request.Builder rb = new okhttp3.Request.Builder().url(u);
                String type = null;
                java.util.Iterator<String> keys = hs.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = hs.getString(k);
                    if (v == null) continue;
                    if ("content-type".equalsIgnoreCase(k)) type = v;
                    rb.header(k, v);
                }
                okhttp3.RequestBody rbody = null;
                if (!"GET".equals(method) && !"HEAD".equals(method)) {
                    rbody = okhttp3.RequestBody.create(body == null ? "" : body, okhttp3.MediaType.parse(type != null ? type : "text/plain; charset=utf-8"));
                }
                rb.method(method, rbody);
                try (okhttp3.Response res = DohClient.get().newCall(rb.build()).execute()) {
                    JSObject out = new JSObject();
                    out.put("status", res.code());
                    out.put("type", res.header("Content-Type", ""));
                    out.put("text", res.body() != null ? res.body().string() : "");
                    call.resolve(out);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    /** Settings → Network → Secure DNS on / off: every host's lookups through DNS over HTTPS. { on } */
    @PluginMethod
    public void dohAll(PluginCall call) {
        DohClient.all = Boolean.TRUE.equals(call.getBoolean("on", false));
        call.resolve();
    }

    /**
     * WebDAV (Nextcloud, Synology, pCloud…): a request with any method — PROPFIND lists a folder.
     * The web view's own requests can't send PROPFIND on Android, so it goes through OkHttp here.
     * { url, method, headers, body } → { status, text }.
     */
    @PluginMethod
    public void davRequest(PluginCall call) {
        String url = call.getString("url", "");
        String method = call.getString("method", "PROPFIND");
        String body = call.getString("body", null);
        JSObject hs = call.getObject("headers", new JSObject());
        new Thread(() -> {
            try {
                okhttp3.OkHttpClient client = new okhttp3.OkHttpClient.Builder()
                    .connectTimeout(20, java.util.concurrent.TimeUnit.SECONDS)
                    .readTimeout(60, java.util.concurrent.TimeUnit.SECONDS)
                    .build();
                okhttp3.Request.Builder rb = new okhttp3.Request.Builder().url(url);
                java.util.Iterator<String> keys = hs.keys();
                String type = "application/xml; charset=utf-8";
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = hs.getString(k);
                    if (v == null) continue;
                    if ("content-type".equalsIgnoreCase(k)) type = v;
                    else rb.header(k, v);
                }
                okhttp3.RequestBody rq = body == null ? (method.equals("GET") || method.equals("HEAD") ? null : okhttp3.RequestBody.create(new byte[0], null))
                    : okhttp3.RequestBody.create(body, okhttp3.MediaType.parse(type));
                rb.method(method, rq);
                try (okhttp3.Response res = client.newCall(rb.build()).execute()) {
                    JSObject out = new JSObject();
                    out.put("status", res.code());
                    out.put("text", res.body() != null ? res.body().string() : "");
                    call.resolve(out);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        }).start();
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("Missing url");
            return;
        }
        Intent i = new Intent(getContext(), InkwellWebActivity.class);
        i.putExtra("url", url);
        i.putExtra("title", call.getString("title", ""));
        i.putExtra("capture", call.getBoolean("capture", false));
        i.putExtra("reader", call.getBoolean("reader", false));
        // qBittorrent settings, so captured downloads are sent from the browser screen itself.
        i.putExtra("qbit", call.getString("qbit", ""));
        getActivity().startActivity(i);
        call.resolve();
    }

    /** Hand a link to Android, so an installed app opens it; otherwise the browser does. */
    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("Missing url");
            return;
        }
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            // A chosen app (e.g. your torrent app for magnet links) instead of the "Open with" list.
            String pkg = call.getString("package", "");
            if (pkg != null && !pkg.isEmpty()) i.setPackage(pkg);
            getActivity().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("No app can open this link");
        }
    }

    // ---------------------------------------------------------------- storage (Settings → Storage)

    private static long sizeOf(File f) {
        if (f == null || !f.exists()) return 0;
        if (f.isFile()) return f.length();
        long n = 0;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) n += sizeOf(k);
        return n;
    }

    private static void deleteTree(File f) {
        if (f == null || !f.exists()) return;
        File[] kids = f.listFiles();
        if (kids != null) for (File k : kids) deleteTree(k);
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }

    /**
     * What AudioYam keeps on the phone, by kind: { total, update, temp, covers, web, books: [{ name,
     * bytes }], voices: [{ id, bytes }], downloads }. "web" is the web view's own storage (kept ebooks
     * and comics, offline chapters, settings — the app splits it up itself).
     */
    @PluginMethod
    public void storageUsage(PluginCall call) {
        getBridge().execute(() -> {
            try {
                File files = getContext().getFilesDir();
                File cache = getContext().getCacheDir();
                File data = files.getParentFile();
                JSObject o = new JSObject();
                long update = sizeOf(new File(cache, "update"));
                long covers = sizeOf(new File(cache, "local-covers"));
                long cacheAll = sizeOf(cache);
                o.put("update", update);
                o.put("covers", covers);
                o.put("temp", Math.max(0, cacheAll - update - covers));
                o.put("web", data != null ? sizeOf(new File(data, "app_webview")) : 0);
                JSArray books = new JSArray();
                File[] bk = new File(files, "books").listFiles();
                if (bk != null) for (File f : bk) { JSObject b = new JSObject(); b.put("name", f.getName()); b.put("bytes", sizeOf(f)); books.put(b); }
                o.put("books", books);
                JSArray voices = new JSArray();
                File[] vs = new File(files, "voices").listFiles();
                if (vs != null) for (File f : vs) if (f.isDirectory()) { JSObject v = new JSObject(); v.put("id", f.getName()); v.put("bytes", sizeOf(f)); voices.put(v); }
                o.put("voices", voices);
                File ext = getContext().getExternalFilesDir(null);
                o.put("downloads", ext != null ? sizeOf(new File(ext, "downloads")) : 0);
                o.put("total", (data != null ? sizeOf(data) : sizeOf(files) + cacheAll) + (ext != null ? sizeOf(ext) : 0));
                call.resolve(o);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    /**
     * Clear what can go without losing anything: "update" (old update files) or "temp" (read-aloud
     * audio, shared pictures, the web view's download cache — made again when needed). Covers made
     * for phone books stay (they'd show as broken).
     */
    @PluginMethod
    public void storageClear(PluginCall call) {
        String what = call.getString("what", "");
        if (!"update".equals(what) && !"temp".equals(what)) {
            call.reject("Unknown kind");
            return;
        }
        getBridge().execute(() -> {
            File cache = getContext().getCacheDir();
            if ("update".equals(what)) deleteTree(new File(cache, "update"));
            else {
                File[] kids = cache.listFiles();
                if (kids != null) for (File k : kids) {
                    String n = k.getName();
                    // The web view's own cache is cleared through the web view (below), not underneath it.
                    if (n.equals("local-covers") || n.equals("update") || n.equalsIgnoreCase("WebView") || n.startsWith("org.chromium")) continue;
                    deleteTree(k);
                }
                getActivity().runOnUiThread(() -> {
                    try {
                        getBridge().getWebView().clearCache(true);
                    } catch (Exception ignored) {
                    }
                });
            }
            call.resolve();
        });
    }

    /** The apps on this phone that open magnet links (torrent apps): [{ package, name }]. */
    @PluginMethod
    public void magnetApps(PluginCall call) {
        JSObject ret = new JSObject();
        com.getcapacitor.JSArray apps = new com.getcapacitor.JSArray();
        try {
            android.content.pm.PackageManager pm = getContext().getPackageManager();
            Intent probe = new Intent(Intent.ACTION_VIEW, Uri.parse("magnet:?xt=urn:btih:0000000000000000000000000000000000000000"));
            java.util.HashSet<String> seen = new java.util.HashSet<>();
            for (android.content.pm.ResolveInfo ri : pm.queryIntentActivities(probe, 0)) {
                String pkg = ri.activityInfo.packageName;
                if (pkg.equals(getContext().getPackageName()) || !seen.add(pkg)) continue;
                JSObject a = new JSObject();
                a.put("package", pkg);
                CharSequence label = ri.loadLabel(pm);
                a.put("name", label != null ? label.toString() : pkg);
                apps.put(a);
            }
        } catch (Exception ignored) {
        }
        ret.put("apps", apps);
        call.resolve(ret);
    }

    /** Open another app by its package name; its Play Store page if it isn't installed. */
    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("package");
        if (pkg == null || pkg.isEmpty()) {
            call.reject("Missing package");
            return;
        }
        JSObject ret = new JSObject();
        String name = call.getString("name", "");
        try {
            android.content.pm.PackageManager pm = getContext().getPackageManager();
            Intent launch = pm.getLaunchIntentForPackage(pkg);
            // Not under that id: look for an installed app with this name.
            if (launch == null && !name.isEmpty()) {
                Intent main = new Intent(Intent.ACTION_MAIN);
                main.addCategory(Intent.CATEGORY_LAUNCHER);
                for (android.content.pm.ResolveInfo ri : pm.queryIntentActivities(main, 0)) {
                    CharSequence label = ri.loadLabel(pm);
                    if (label != null && label.toString().toLowerCase().contains(name.toLowerCase())
                        && !ri.activityInfo.packageName.equals(getContext().getPackageName())) {
                        launch = new Intent(Intent.ACTION_MAIN);
                        launch.addCategory(Intent.CATEGORY_LAUNCHER);
                        launch.setClassName(ri.activityInfo.packageName, ri.activityInfo.name);
                        ret.put("package", ri.activityInfo.packageName);
                        break;
                    }
                }
            }
            if (launch != null) {
                launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(launch);
                ret.put("opened", "app");
                call.resolve(ret);
                return;
            }
        } catch (Exception ignored) {
        }
        try {
            Intent store = new Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=" + pkg));
            store.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(store);
            ret.put("opened", "store");
            call.resolve(ret);
        } catch (Exception e) {
            try {
                Intent web = new Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=" + pkg));
                web.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(web);
                ret.put("opened", "web");
                call.resolve(ret);
            } catch (Exception e2) {
                call.reject("Couldn't open the app");
            }
        }
    }

    /** A short message that shows over any screen (e.g. while the in-app browser is open). */
    @PluginMethod
    public void toast(PluginCall call) {
        String text = call.getString("text", "");
        getActivity().runOnUiThread(() -> Toast.makeText(getContext(), text, Toast.LENGTH_LONG).show());
        call.resolve();
    }

    /** Share plain text through Android's share sheet (e.g. a problem report into the Claude app). */
    @PluginMethod
    public void shareText(PluginCall call) {
        String text = call.getString("text", "");
        String title = call.getString("title", "Share");
        Intent send = new Intent(Intent.ACTION_SEND);
        send.setType("text/plain");
        send.putExtra(Intent.EXTRA_TEXT, text);
        send.putExtra(Intent.EXTRA_SUBJECT, call.getString("subject", "AudioYam"));
        Intent chooser = Intent.createChooser(send, title);
        chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getActivity().runOnUiThread(() -> {
            try {
                getContext().startActivity(chooser);
                call.resolve();
            } catch (Exception e) {
                call.reject("Could not open the share sheet: " + e.getMessage());
            }
        });
    }

    /**
     * Download a file (e.g. an EPUB) and open Android's share sheet for it —
     * pick Kindle ("Send to Kindle") or email it to your @kindle.com address.
     */
    @PluginMethod
    public void shareFile(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name", "book.epub").replaceAll("[\\\\/:*?\"<>|]", " ").trim();
        String mime = call.getString("mime", "application/epub+zip");
        String title = call.getString("title", "Send to Kindle");
        // Optional: your Kindle's e-mail address — opens your e-mail app with the book attached.
        String email = call.getString("email", "");
        if (url == null) {
            call.reject("Missing url");
            return;
        }
        new Thread(() -> {
            try {
                File dir = new File(getContext().getCacheDir(), "share");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                File f = new File(dir, name);
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                // Same downloader as updates: follows redirects, has timeouts, several connections.
                ParallelDownloader.fetch(url, f, 2, null);
                if (looksLikeWebPage(f)) {
                    //noinspection ResultOfMethodCallIgnored
                    f.delete();
                    throw new Exception("the link gave a web page instead of the ebook file — try opening it in the browser");
                }
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
                Intent send = new Intent(Intent.ACTION_SEND);
                send.setType(mime);
                send.putExtra(Intent.EXTRA_STREAM, uri);
                send.putExtra(Intent.EXTRA_SUBJECT, name);
                send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                if (email != null && !email.isEmpty()) {
                    // Only e-mail apps, addressed to the Kindle.
                    send.putExtra(Intent.EXTRA_EMAIL, new String[] { email });
                    send.putExtra(Intent.EXTRA_TEXT, "Sent from AudioYam");
                    send.setSelector(new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")));
                }
                Intent chooser = Intent.createChooser(send, title);
                chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
                getActivity().runOnUiThread(() -> {
                    try {
                        getActivity().startActivity(chooser);
                        call.resolve();
                    } catch (Throwable t) {
                        call.reject("Couldn't open the share menu: " + t.getMessage());
                    }
                });
            } catch (Throwable e) {
                call.reject("Couldn't get the ebook: " + e.getMessage());
            }
        }).start();
    }

    /**
     * Download a file and e-mail it straight to Kindle addresses through your mail server (Gmail
     * by default, see GmailSender) — no e-mail app or share menu.
     */
    @PluginMethod
    public void mailFile(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name", "book.epub").replaceAll("[\\\\/:*?\"<>|]", " ").trim();
        String mime = call.getString("mime", "application/epub+zip");
        String from = call.getString("from", "");
        String password = call.getString("password", "");
        // The mail server (Settings → Send to Kindle); Gmail when none is given.
        String host = call.getString("host", "smtp.gmail.com");
        int port = call.getInt("port", 465);
        String security = call.getString("security", "ssl");
        String user = call.getString("user", from);
        java.util.List<String> to = new java.util.ArrayList<>();
        try {
            com.getcapacitor.JSArray list = call.getArray("to");
            for (int i = 0; list != null && i < list.length(); i++) to.add(list.getString(i));
        } catch (Exception ignored) {
        }
        if (url == null || to.isEmpty() || from.isEmpty() || password.isEmpty()) {
            call.reject("Missing book, Kindle address or sender");
            return;
        }
        new Thread(() -> {
            File f = null;
            try {
                File dir = new File(getContext().getCacheDir(), "share");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                f = new File(dir, name);
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                ParallelDownloader.fetch(url, f, 2, null);
                if (looksLikeWebPage(f)) throw new Exception("the link gave a web page instead of the ebook file");
                GmailSender.send(host, port, security, user, from, password, to, name.replaceAll("\\.[A-Za-z0-9]{2,5}$", ""), f, name, mime);
                call.resolve();
            } catch (Throwable e) {
                call.reject("Couldn't send it: " + e.getMessage());
            } finally {
                //noinspection ResultOfMethodCallIgnored
                if (f != null) f.delete();
            }
        }).start();
    }

    /**
     * Your notes and highlights, also kept as small files in the app's own storage: the web
     * storage has a hard limit of about 5 MB for everything, and once it is full new saves
     * fail. These files have no such limit (and go with the app's data, like the rest).
     */
    @PluginMethod
    public void keepWrite(PluginCall call) {
        String name = call.getString("name", "").replaceAll("[^A-Za-z0-9_-]", "");
        String text = call.getString("text");
        if (name.isEmpty() || text == null) {
            call.reject("Missing name or text");
            return;
        }
        try {
            File dir = new File(getContext().getFilesDir(), "keep");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            File tmp = new File(dir, name + ".tmp");
            try (FileOutputStream out = new FileOutputStream(tmp)) {
                out.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            File f = new File(dir, name + ".json");
            if (!tmp.renameTo(f)) {
                //noinspection ResultOfMethodCallIgnored
                f.delete();
                if (!tmp.renameTo(f)) throw new java.io.IOException("rename failed");
            }
            call.resolve();
        } catch (Throwable e) {
            call.reject("Couldn't save: " + e.getMessage());
        }
    }

    @PluginMethod
    public void keepRead(PluginCall call) {
        String name = call.getString("name", "").replaceAll("[^A-Za-z0-9_-]", "");
        JSObject ret = new JSObject();
        File f = new File(new File(getContext().getFilesDir(), "keep"), name + ".json");
        if (name.isEmpty() || !f.exists()) {
            call.resolve(ret);
            return;
        }
        try {
            java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
            try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
                byte[] b = new byte[16384];
                for (int n; (n = in.read(b)) > 0; ) buf.write(b, 0, n);
            }
            ret.put("text", buf.toString("UTF-8"));
            call.resolve(ret);
        } catch (Throwable e) {
            call.reject("Couldn't read: " + e.getMessage());
        }
    }

    /** A download that is really an HTML page (login, captcha, error) rather than the file. */
    private static boolean looksLikeWebPage(File f) {
        try (java.io.FileInputStream in = new java.io.FileInputStream(f)) {
            byte[] head = new byte[256];
            int n = in.read(head);
            if (n <= 0) return true;
            String s = new String(head, 0, n, java.nio.charset.StandardCharsets.ISO_8859_1).trim().toLowerCase(java.util.Locale.ROOT);
            return s.startsWith("<!doctype html") || s.startsWith("<html") || s.startsWith("<head");
        } catch (Exception e) {
            return false;
        }
    }

    /** Share a picture made in the app (a quote card) with text, through the share sheet. */
    @PluginMethod
    public void shareImage(PluginCall call) {
        String data = call.getString("data");
        String name = call.getString("name", "audiohub-quote.jpg").replaceAll("[\\\\/:*?\"<>|]", " ").trim();
        String text = call.getString("text", "");
        String title = call.getString("title", "Share");
        if (data == null || data.isEmpty()) {
            call.reject("Missing picture");
            return;
        }
        try {
            File dir = new File(getContext().getCacheDir(), "share");
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
            File f = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(f)) {
                out.write(android.util.Base64.decode(data, android.util.Base64.DEFAULT));
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", f);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(call.getString("mime", "image/jpeg"));
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.putExtra(Intent.EXTRA_TEXT, text);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, title);
            chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(chooser);
                    call.resolve();
                } catch (Throwable t) {
                    call.reject("Couldn't open the share menu: " + t.getMessage());
                }
            });
        } catch (Throwable e) {
            call.reject("Couldn't share it: " + e.getMessage());
        }
    }

    /**
     * A file into the phone's Downloads folder through Android's own download manager (its
     * notification shows the progress; open it with any app). Used for ebooks and comics that
     * the app's readers don't open, or that you want to keep outside the app.
     */
    @PluginMethod
    public void saveToDownloads(PluginCall call) {
        String url = call.getString("url");
        String name = call.getString("name", "book").replaceAll("[\\\\/:*?\"<>|]", " ").trim();
        if (url == null) {
            call.reject("Missing url");
            return;
        }
        try {
            android.app.DownloadManager dm = (android.app.DownloadManager) getContext().getSystemService(android.content.Context.DOWNLOAD_SERVICE);
            android.app.DownloadManager.Request req = new android.app.DownloadManager.Request(Uri.parse(url));
            req.setTitle(name);
            req.setMimeType(call.getString("mime", "application/octet-stream"));
            req.setNotificationVisibility(android.app.DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            // Comics go to Downloads/Audiohub/Comics (one copy, read from there by the app).
            String folder = call.getString("folder", "").replaceAll("[^A-Za-z0-9 /_-]", "").replaceAll("^/+|/+$", "");
            req.setDestinationInExternalPublicDir(android.os.Environment.DIRECTORY_DOWNLOADS, folder.isEmpty() ? name : folder + "/" + name);
            long id = dm.enqueue(req);
            JSObject r = new JSObject();
            r.put("id", id);
            call.resolve(r);
        } catch (Throwable e) {
            call.reject("Couldn't save it: " + e.getMessage());
        }
    }

    /**
     * How a download started with saveToDownloads is going: { status: running | paused | done |
     * failed, bytes, total, reason } — the app shows the progress and opens the file when done.
     */
    @PluginMethod
    public void downloadState(PluginCall call) {
        long id = call.getLong("id", -1L);
        android.app.DownloadManager dm = (android.app.DownloadManager) getContext().getSystemService(android.content.Context.DOWNLOAD_SERVICE);
        try (android.database.Cursor c = dm.query(new android.app.DownloadManager.Query().setFilterById(id))) {
            if (c == null || !c.moveToFirst()) {
                call.reject("That download is gone");
                return;
            }
            int st = c.getInt(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_STATUS));
            JSObject r = new JSObject();
            r.put("status", st == android.app.DownloadManager.STATUS_SUCCESSFUL ? "done" : st == android.app.DownloadManager.STATUS_FAILED ? "failed" : st == android.app.DownloadManager.STATUS_PAUSED ? "paused" : "running");
            r.put("bytes", c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)));
            r.put("total", c.getLong(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_TOTAL_SIZE_BYTES)));
            r.put("reason", c.getInt(c.getColumnIndexOrThrow(android.app.DownloadManager.COLUMN_REASON)));
            call.resolve(r);
        } catch (Throwable e) {
            call.reject("Couldn't check the download: " + e.getMessage());
        }
    }

    // ---------------------------------------------------------------- a site at a fixed address
    private final java.util.concurrent.ExecutorService pinned = java.util.concurrent.Executors.newFixedThreadPool(4);

    /**
     * A web page fetched with some names pointed at fixed addresses (like a computer's hosts file):
     * { url, pins: { "audiobookbay.lu": "176.97.124.219" }, timeout } → { status, url, body }.
     * AudiobookBay's own address book entry broke (2 Dec) while its server still answers; the
     * connection still asks for the real name, so its certificate is checked as usual.
     */
    @PluginMethod
    public void pinnedGet(PluginCall call) {
        String url = call.getString("url", "");
        JSObject pins = call.getObject("pins", new JSObject());
        int timeout = Math.max(3000, Math.min(60000, call.getInt("timeout", 15000)));
        pinned.execute(() -> {
            try {
                okhttp3.OkHttpClient client = new okhttp3.OkHttpClient.Builder()
                    .connectTimeout(timeout, java.util.concurrent.TimeUnit.MILLISECONDS)
                    .readTimeout(timeout, java.util.concurrent.TimeUnit.MILLISECONDS)
                    .followRedirects(true)
                    .dns(host -> {
                        String ip = pins.optString(host.toLowerCase(java.util.Locale.ROOT), "");
                        if (!ip.isEmpty()) return java.util.Collections.singletonList(java.net.InetAddress.getByName(ip));
                        return okhttp3.Dns.SYSTEM.lookup(host);
                    })
                    .build();
                okhttp3.Request req = new okhttp3.Request.Builder()
                    .url(url)
                    .header("User-Agent", "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36")
                    .header("Accept", "text/html")
                    .header("Accept-Language", "en-US,en;q=0.9")
                    .build();
                try (okhttp3.Response res = client.newCall(req).execute()) {
                    String body = res.body() != null ? res.body().string() : "";
                    if (body.length() > 3_000_000) body = body.substring(0, 3_000_000);
                    JSObject o = new JSObject();
                    o.put("status", res.code());
                    o.put("url", res.request().url().toString());
                    o.put("body", body);
                    call.resolve(o);
                }
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }
}
