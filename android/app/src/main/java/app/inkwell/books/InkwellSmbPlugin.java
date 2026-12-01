package app.inkwell.books;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.hierynomus.msdtyp.AccessMask;
import com.hierynomus.msfscc.FileAttributes;
import com.hierynomus.msfscc.fileinformation.FileIdBothDirectoryInformation;
import com.hierynomus.msfscc.fileinformation.FileStandardInformation;
import com.hierynomus.mssmb2.SMB2CreateDisposition;
import com.hierynomus.mssmb2.SMB2ShareAccess;
import com.hierynomus.smbj.SMBClient;
import com.hierynomus.smbj.SmbConfig;
import com.hierynomus.smbj.auth.AuthenticationContext;
import com.hierynomus.smbj.connection.Connection;
import com.hierynomus.smbj.session.Session;
import com.hierynomus.smbj.share.DiskShare;
import com.hierynomus.smbj.share.File;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/**
 * Home shares (SMB 2/3: a NAS or a computer's shared folder) with the smbj library.
 * list() reads a folder. serve() starts a small server on 127.0.0.1 that hands share files to
 * the player, downloads and reader as plain http links with byte ranges, so SMB books work like
 * WebDAV books. Links carry a random token; only this phone can reach the server.
 */
@CapacitorPlugin(name = "InkwellSmb")
public class InkwellSmbPlugin extends Plugin {

    private static final SMBClient CLIENT = new SMBClient(
        SmbConfig.builder().withTimeout(30, TimeUnit.SECONDS).withSoTimeout(45, TimeUnit.SECONDS).build()
    );
    private static final Map<String, DiskShare> OPEN = new HashMap<>();
    private static final Map<String, JSONObject> SERVERS = new HashMap<>();
    private static final ExecutorService POOL = Executors.newCachedThreadPool();
    private static ServerSocket server;
    private static String token;

    private static String key(JSONObject s) {
        return s.optString("host") + "|" + s.optString("share") + "|" + s.optString("user") + "|" + s.optString("domain");
    }

    /** The share, connected (reused while it stays connected). */
    private static synchronized DiskShare share(JSONObject s, boolean fresh) throws Exception {
        String k = key(s);
        DiskShare d = OPEN.get(k);
        if (d != null && (fresh || !d.isConnected())) {
            try { d.close(); } catch (Exception ignored) {}
            d = null;
            OPEN.remove(k);
        }
        if (d != null) return d;
        String host = s.optString("host").trim();
        int port = 445;
        int colon = host.lastIndexOf(':');
        if (colon > 0 && host.indexOf(':') == colon) {
            try { port = Integer.parseInt(host.substring(colon + 1)); host = host.substring(0, colon); } catch (NumberFormatException ignored) {}
        }
        Connection c = CLIENT.connect(host, port);
        String user = s.optString("user");
        AuthenticationContext auth = user.isEmpty()
            ? AuthenticationContext.guest()
            : new AuthenticationContext(user, s.optString("pass").toCharArray(), s.optString("domain"));
        Session session = c.authenticate(auth);
        d = (DiskShare) session.connectShare(s.optString("share"));
        OPEN.put(k, d);
        return d;
    }

    private static String smbPath(String p) {
        String x = p == null ? "" : p.replace('/', '\\');
        while (x.startsWith("\\")) x = x.substring(1);
        while (x.endsWith("\\")) x = x.substring(0, x.length() - 1);
        return x;
    }

    private static JSONObject cfgOf(PluginCall call) {
        JSONObject s = new JSONObject();
        try {
            for (String k : new String[] { "host", "share", "user", "pass", "domain" }) s.put(k, call.getString(k, ""));
        } catch (Exception ignored) {}
        return s;
    }

    private static String nice(Exception e) {
        String m = String.valueOf(e.getMessage());
        if (m.contains("STATUS_LOGON_FAILURE") || m.contains("STATUS_ACCESS_DENIED")) return "The share refused the sign-in — check the username and password";
        if (m.contains("STATUS_BAD_NETWORK_NAME")) return "No shared folder with that name on this computer";
        if (m.contains("STATUS_OBJECT_NAME_NOT_FOUND") || m.contains("STATUS_OBJECT_PATH_NOT_FOUND")) return "That folder isn't on the share";
        if (e instanceof java.net.UnknownHostException) return "Can't find that computer — check the address (or use its IP address)";
        if (e instanceof java.net.ConnectException || e instanceof java.net.SocketTimeoutException || m.contains("connect")) return "The computer didn't answer — are you on its Wi-Fi (or Tailscale)?";
        return "Couldn't open the share: " + m;
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSONObject s = cfgOf(call);
        String path = smbPath(call.getString("path", ""));
        POOL.execute(() -> {
            try {
                List<FileIdBothDirectoryInformation> items;
                try {
                    items = share(s, false).list(path);
                } catch (Exception first) {
                    items = share(s, true).list(path); // the old connection had gone stale
                }
                JSArray out = new JSArray();
                for (FileIdBothDirectoryInformation f : items) {
                    String n = f.getFileName();
                    if (n == null || n.equals(".") || n.equals("..") || n.startsWith(".")) continue;
                    boolean dir = (f.getFileAttributes() & FileAttributes.FILE_ATTRIBUTE_DIRECTORY.getValue()) != 0;
                    JSObject o = new JSObject();
                    o.put("name", n);
                    o.put("dir", dir);
                    o.put("size", dir ? 0 : f.getEndOfFile());
                    out.put(o);
                }
                JSObject r = new JSObject();
                r.put("items", out);
                call.resolve(r);
            } catch (Exception e) {
                call.reject(nice(e));
            }
        });
    }

    /** Remember the shares' sign-ins and start the local server once: { base: "http://127.0.0.1:port/token" }. */
    @PluginMethod
    public void serve(PluginCall call) {
        try {
            JSArray list = call.getArray("servers", new JSArray());
            synchronized (SERVERS) {
                SERVERS.clear();
                for (int i = 0; i < list.length(); i++) {
                    JSONObject s = list.getJSONObject(i);
                    SERVERS.put(s.optString("id"), s);
                }
            }
            startServer();
            JSObject r = new JSObject();
            r.put("base", "http://127.0.0.1:" + server.getLocalPort() + "/" + token);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("Couldn't start the home-share player: " + e.getMessage());
        }
    }

    private static synchronized void startServer() throws Exception {
        if (server != null && !server.isClosed()) return;
        byte[] b = new byte[12];
        new SecureRandom().nextBytes(b);
        StringBuilder t = new StringBuilder();
        for (byte x : b) t.append(String.format(Locale.ROOT, "%02x", x));
        token = t.toString();
        server = new ServerSocket(0, 16, InetAddress.getLoopbackAddress());
        Thread th = new Thread(() -> {
            while (!server.isClosed()) {
                try {
                    Socket sock = server.accept();
                    POOL.execute(() -> handle(sock));
                } catch (Exception ignored) {}
            }
        }, "smb-serve");
        th.setDaemon(true);
        th.start();
    }

    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("mp3", "audio/mpeg"); TYPES.put("m4b", "audio/mp4"); TYPES.put("m4a", "audio/mp4"); TYPES.put("mp4", "audio/mp4");
        TYPES.put("aac", "audio/aac"); TYPES.put("flac", "audio/flac"); TYPES.put("ogg", "audio/ogg"); TYPES.put("oga", "audio/ogg");
        TYPES.put("opus", "audio/ogg"); TYPES.put("wav", "audio/wav"); TYPES.put("mka", "audio/x-matroska");
        TYPES.put("epub", "application/epub+zip"); TYPES.put("pdf", "application/pdf");
    }

    private static void reply(OutputStream out, String status) throws Exception {
        out.write(("HTTP/1.1 " + status + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
        out.flush();
    }

    /** GET/HEAD /token/<server id>/<path> with an optional Range: bytes=a-b. */
    private static void handle(Socket sock) {
        try (Socket s = sock) {
            s.setSoTimeout(60000);
            BufferedReader in = new BufferedReader(new InputStreamReader(s.getInputStream(), StandardCharsets.ISO_8859_1));
            OutputStream out = s.getOutputStream();
            String line = in.readLine();
            if (line == null) return;
            String[] req = line.split(" ");
            String range = null;
            for (String h; (h = in.readLine()) != null && !h.isEmpty(); ) {
                if (h.toLowerCase(Locale.ROOT).startsWith("range:")) range = h.substring(6).trim();
            }
            if (req.length < 2 || !(req[0].equals("GET") || req[0].equals("HEAD"))) { reply(out, "405 Method Not Allowed"); return; }
            String p = req[1];
            int q = p.indexOf('?');
            if (q >= 0) p = p.substring(0, q);
            String[] parts = p.split("/", 4); // "", token, id, path
            if (parts.length < 4 || !parts[1].equals(token)) { reply(out, "403 Forbidden"); return; }
            JSONObject cfg;
            synchronized (SERVERS) { cfg = SERVERS.get(URLDecoder.decode(parts[2], "UTF-8")); }
            if (cfg == null) { reply(out, "404 Not Found"); return; }
            StringBuilder path = new StringBuilder();
            for (String seg : parts[3].split("/")) {
                if (seg.isEmpty()) continue;
                if (path.length() > 0) path.append('\\');
                path.append(URLDecoder.decode(seg.replace("+", "%2B"), "UTF-8"));
            }
            File f;
            try {
                f = open(share(cfg, false), path.toString());
            } catch (Exception first) {
                try {
                    f = open(share(cfg, true), path.toString());
                } catch (Exception e) {
                    reply(out, "404 Not Found");
                    return;
                }
            }
            try (File file = f) {
                long size = file.getFileInformation(FileStandardInformation.class).getEndOfFile();
                long from = 0, to = size - 1;
                boolean partial = false;
                if (range != null && range.startsWith("bytes=")) {
                    String r = range.substring(6).split(",")[0].trim();
                    int dash = r.indexOf('-');
                    try {
                        if (dash == 0) {
                            from = Math.max(0, size - Long.parseLong(r.substring(1)));
                        } else {
                            from = Long.parseLong(r.substring(0, dash));
                            if (dash < r.length() - 1) to = Math.min(size - 1, Long.parseLong(r.substring(dash + 1)));
                        }
                        partial = true;
                    } catch (NumberFormatException ignored) {}
                    if (from >= size && size > 0) {
                        out.write(("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */" + size + "\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").getBytes(StandardCharsets.ISO_8859_1));
                        return;
                    }
                }
                String name = path.toString();
                String ext = name.contains(".") ? name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT) : "";
                String type = TYPES.containsKey(ext) ? TYPES.get(ext) : "application/octet-stream";
                long len = Math.max(0, to - from + 1);
                StringBuilder head = new StringBuilder();
                head.append(partial ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
                head.append("Content-Type: ").append(type).append("\r\n");
                head.append("Accept-Ranges: bytes\r\n");
                head.append("Content-Length: ").append(len).append("\r\n");
                if (partial) head.append("Content-Range: bytes ").append(from).append('-').append(to).append('/').append(size).append("\r\n");
                head.append("Connection: close\r\n\r\n");
                out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
                if (req[0].equals("HEAD")) { out.flush(); return; }
                byte[] buf = new byte[256 * 1024];
                long pos = from;
                while (pos <= to) {
                    int want = (int) Math.min(buf.length, to - pos + 1);
                    int n = file.read(buf, pos, 0, want);
                    if (n <= 0) break;
                    out.write(buf, 0, n);
                    pos += n;
                }
                out.flush();
            }
        } catch (Exception ignored) {
            // the player closed the link (a seek) or the share went away
        }
    }

    private static File open(DiskShare d, String path) {
        return d.openFile(path, EnumSet.of(AccessMask.GENERIC_READ), null, SMB2ShareAccess.ALL, SMB2CreateDisposition.FILE_OPEN, null);
    }
}
