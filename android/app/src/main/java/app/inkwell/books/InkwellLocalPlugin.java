package app.inkwell.books;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.DocumentsContract;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

/**
 * Audiobooks already on the phone: the user picks a folder once (Android asks for
 * that folder only), and the app lists its audio files to play them in place.
 */
@CapacitorPlugin(name = "InkwellLocal")
public class InkwellLocalPlugin extends Plugin {

    private static final Pattern AUDIO = Pattern.compile("(?i).*\\.(mp3|m4b|m4a|aac|flac|ogg|oga|opus|wav|wma|mka)$");
    private static final Pattern EBOOK = Pattern.compile("(?i).*\\.(epub|pdf)$");
    private static final Pattern IMAGE = Pattern.compile("(?i)^(cover|folder|front|album|art)[^/]*\\.(jpe?g|png|webp)$");
    private static final int MAX_FILES = 20000;

    // ---- ebooks opened with / shared to AudioYam ---------------------------------

    /** A file another app opened with / shared to AudioYam, if any is waiting (copied into the app). */
    @PluginMethod
    public void incoming(PluginCall call) {
        Intent i = getActivity() != null ? getActivity().getIntent() : null;
        JSObject o = takeBook(i);
        if (o != null && getActivity() != null) getActivity().setIntent(new Intent()); // handled once
        call.resolve(o != null ? o : new JSObject());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        JSObject o = takeBook(intent);
        if (o != null) notifyListeners("incoming", o);
    }

    private JSObject takeBook(Intent i) {
        if (i == null) return null;
        // A link / text or a picture shared to AudioYam ("Find books in…"): handed to the app as is.
        if (Intent.ACTION_SEND.equals(i.getAction()) && i.getType() != null) {
            String type = i.getType();
            if (type.startsWith("text/")) {
                CharSequence t = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
                if (t == null) return null;
                JSObject o = new JSObject();
                o.put("text", t.toString());
                CharSequence subj = i.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
                if (subj != null) o.put("subject", subj.toString());
                return o;
            }
            if (type.startsWith("image/")) {
                Uri img = i.getParcelableExtra(Intent.EXTRA_STREAM);
                if (img == null) return null;
                java.io.File out = new java.io.File(getContext().getCacheDir(), "shared-" + System.currentTimeMillis() + ".img");
                try (java.io.InputStream in = getContext().getContentResolver().openInputStream(img); java.io.OutputStream os = new java.io.FileOutputStream(out)) {
                    if (in == null) return null;
                    byte[] b = new byte[1 << 16];
                    int n;
                    while ((n = in.read(b)) > 0) os.write(b, 0, n);
                } catch (Exception e) {
                    return null;
                }
                JSObject o = new JSObject();
                o.put("image", "data:" + type + ";base64," + android.util.Base64.encodeToString(readAll(out), android.util.Base64.NO_WRAP));
                //noinspection ResultOfMethodCallIgnored
                out.delete();
                return o;
            }
        }
        Uri uri = null;
        if (Intent.ACTION_VIEW.equals(i.getAction())) uri = i.getData();
        else if (Intent.ACTION_SEND.equals(i.getAction())) uri = i.getParcelableExtra(Intent.EXTRA_STREAM);
        if (uri == null || "app.inkwell.books".equals(uri.getScheme())) return null;
        String name = nameOf(uri);
        if ((name == null || name.isEmpty()) && i.getStringExtra("inkwell_name") != null) name = i.getStringExtra("inkwell_name");
        if (name == null || name.isEmpty()) name = uri.getLastPathSegment() != null ? uri.getLastPathSegment() : "book";
        String mime = i.getType() != null ? i.getType() : getContext().getContentResolver().getType(uri);
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        boolean pdf = lower.endsWith(".pdf") || "application/pdf".equals(mime);
        boolean epub = lower.endsWith(".epub") || "application/epub+zip".equals(mime);
        // Comics (CBZ: pictures in a zip) open in the app's comic reader.
        boolean cbz = lower.endsWith(".cbz") || "application/vnd.comicbook+zip".equals(mime) || "application/x-cbz".equals(mime);
        boolean cbr = lower.endsWith(".cbr") || "application/vnd.comicbook-rar".equals(mime) || "application/x-cbr".equals(mime);
        if (!pdf && !epub && !cbz && !cbr) return null;
        if (!lower.endsWith(".pdf") && !lower.endsWith(".epub") && !lower.endsWith(".cbz") && !lower.endsWith(".cbr")) name = name + (pdf ? ".pdf" : cbz ? ".cbz" : cbr ? ".cbr" : ".epub");
        // Keep a copy in the app: the other app's permission to read it ends soon.
        java.io.File dir = new java.io.File(getContext().getFilesDir(), "books");
        //noinspection ResultOfMethodCallIgnored
        dir.mkdirs();
        java.io.File out = new java.io.File(dir, name.replaceAll("[\\/:*?\"<>|]+", " ").trim());
        try (java.io.InputStream in = getContext().getContentResolver().openInputStream(uri); java.io.OutputStream os = new java.io.FileOutputStream(out)) {
            if (in == null) return null;
            byte[] b = new byte[1 << 16];
            int n;
            while ((n = in.read(b)) > 0) os.write(b, 0, n);
        } catch (Exception e) {
            JSObject err = new JSObject();
            err.put("error", "Couldn't open that file: " + e.getMessage());
            return err;
        }
        JSObject o = new JSObject();
        o.put("path", out.getAbsolutePath());
        o.put("name", name);
        o.put("format", pdf ? "PDF" : cbz ? "CBZ" : cbr ? "CBR" : "EPUB");
        o.put("size", out.length());
        return o;
    }

    private static byte[] readAll(java.io.File f) {
        try (java.io.InputStream in = new java.io.FileInputStream(f); java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream()) {
            byte[] b = new byte[1 << 16];
            int n;
            while ((n = in.read(b)) > 0) bo.write(b, 0, n);
            return bo.toByteArray();
        } catch (Exception e) {
            return new byte[0];
        }
    }

    /** Pick EPUB / PDF ebooks and CBZ comics to add (copied into the app, like Open with). */
    @PluginMethod
    public void pickBook(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        i.putExtra(Intent.EXTRA_MIME_TYPES, new String[] { "application/epub+zip", "application/pdf", "application/vnd.comicbook+zip", "application/x-cbz", "application/vnd.comicbook-rar", "application/x-cbr", "application/vnd.rar", "application/zip", "application/octet-stream" });
        i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        startActivityForResult(call, i, "onPickBook");
    }

    @ActivityCallback
    private void onPickBook(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        java.util.List<Uri> uris = new java.util.ArrayList<>();
        if (data != null && data.getClipData() != null) for (int k = 0; k < data.getClipData().getItemCount(); k++) uris.add(data.getClipData().getItemAt(k).getUri());
        else if (data != null && data.getData() != null) uris.add(data.getData());
        if (uris.isEmpty()) {
            call.reject("cancelled");
            return;
        }
        getBridge().execute(() -> {
            JSArray books = new JSArray();
            for (Uri u : uris) {
                Intent v = new Intent(Intent.ACTION_VIEW);
                v.setData(u);
                JSObject o = takeBook(v);
                if (o == null) {
                    // Not a book the app opens: say which file, so it isn't skipped in silence.
                    o = new JSObject();
                    String n = nameOf(u);
                    o.put("skipped", n != null ? n : String.valueOf(u.getLastPathSegment()));
                }
                books.put(o);
            }
            JSObject r = new JSObject();
            r.put("books", books);
            call.resolve(r);
        });
    }

    /**
     * A file the phone's download manager just finished (started by the app's Save / Read): copied
     * into the app like Add files, and answered like one picked file ({ path, name, format, size }).
     */
    @PluginMethod
    public void importDownload(PluginCall call) {
        long id = call.getLong("id", -1L);
        String name = call.getString("name", "");
        getBridge().execute(() -> {
            try {
                android.app.DownloadManager dm = (android.app.DownloadManager) getContext().getSystemService(android.content.Context.DOWNLOAD_SERVICE);
                Uri u = dm.getUriForDownloadedFile(id);
                if (u == null) {
                    call.reject("The download isn't there any more");
                    return;
                }
                // link: read it where Android saved it (Downloads/Audiohub/Comics), no copy in the app.
                if (Boolean.TRUE.equals(call.getBoolean("link", false))) {
                    String lower = name.toLowerCase();
                    String fmt = lower.endsWith(".pdf") ? "PDF" : lower.endsWith(".epub") ? "EPUB" : lower.endsWith(".cbz") ? "CBZ" : lower.endsWith(".cbr") ? "CBR" : "";
                    if (fmt.isEmpty()) {
                        call.reject(name + " isn't an EPUB, PDF or comic");
                        return;
                    }
                    long size = 0;
                    try (Cursor c = getContext().getContentResolver().query(u, new String[] { android.provider.OpenableColumns.SIZE }, null, null, null)) {
                        if (c != null && c.moveToFirst()) size = c.getLong(0);
                    } catch (Exception ignored) {
                    }
                    JSObject o = new JSObject();
                    o.put("uri", u.toString());
                    o.put("name", name);
                    o.put("format", fmt);
                    o.put("size", size);
                    call.resolve(o);
                    return;
                }
                Intent v = new Intent(Intent.ACTION_VIEW);
                v.setData(u);
                v.putExtra("inkwell_name", name);
                JSObject o = takeBook(v);
                if (o == null) call.reject(name + " isn't an EPUB, PDF or CBZ");
                else if (o.has("error")) call.reject(o.getString("error"));
                else call.resolve(o);
            } catch (Throwable e) {
                call.reject("Couldn't add the download: " + e.getMessage());
            }
        });
    }

    /** Delete a copied-in book. */
    @PluginMethod
    public void removeIncoming(PluginCall call) {
        String path = call.getString("path", "");
        java.io.File f = new java.io.File(path);
        java.io.File dir = new java.io.File(getContext().getFilesDir(), "books");
        if (f.getAbsolutePath().startsWith(dir.getAbsolutePath())) {
            //noinspection ResultOfMethodCallIgnored
            f.delete();
        }
        call.resolve();
    }

    // Text waiting to be saved. It's sent ahead with stageText, not inside saveFile's call:
    // Capacitor keeps a call that opens another screen in Android's saved state, which is
    // capped at about 1 MB, so a big backup in the call crashed the app (leaving an empty file).
    private static StringBuilder staged = null;

    /** Hand over the text to save, in pieces (reset: true starts a new one). */
    @PluginMethod
    public void stageText(PluginCall call) {
        if (staged == null || call.getBoolean("reset", false)) staged = new StringBuilder();
        staged.append(call.getString("text", ""));
        call.resolve();
    }

    /** Save text as a file where the user chooses (Android's "Save to" screen, Downloads by default). */
    @PluginMethod
    public void saveFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType(call.getString("mime", "application/json"));
        i.putExtra(Intent.EXTRA_TITLE, call.getString("name", "audiohub-backup.json"));
        startActivityForResult(call, i, "onSaveFile");
    }

    @ActivityCallback
    private void onSaveFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            staged = null;
            call.reject("cancelled");
            return;
        }
        try (java.io.OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            if (out == null) throw new Exception("Couldn't open the file");
            String text = staged != null ? staged.toString() : call.getString("text", "");
            staged = null;
            out.write(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));
            JSObject o = new JSObject();
            o.put("name", nameOf(uri));
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Couldn't save the file: " + e.getMessage());
        }
    }

    /** Let the user pick a file and return its text (for restoring a backup). */
    @PluginMethod
    public void openFile(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.addCategory(Intent.CATEGORY_OPENABLE);
        i.setType("*/*");
        startActivityForResult(call, i, "onOpenFile");
    }

    @ActivityCallback
    private void onOpenFile(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            call.reject("cancelled");
            return;
        }
        try (java.io.InputStream in = getContext().getContentResolver().openInputStream(uri)) {
            if (in == null) throw new Exception("Couldn't open the file");
            java.io.ByteArrayOutputStream buf = new java.io.ByteArrayOutputStream();
            byte[] b = new byte[1 << 16];
            int n;
            while ((n = in.read(b)) > 0) {
                buf.write(b, 0, n);
                if (buf.size() > 50_000_000) throw new Exception("That file is too big to be a backup");
            }
            JSObject o = new JSObject();
            o.put("text", buf.toString("UTF-8"));
            o.put("name", nameOf(uri));
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Couldn't read the file: " + e.getMessage());
        }
    }

    private String nameOf(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { android.provider.OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {
        }
        return "";
    }

    /** Let the user choose a folder; keeps access to it after restarts. */
    @PluginMethod
    public void pickFolder(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE);
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        startActivityForResult(call, i, "onFolder");
    }

    @ActivityCallback
    private void onFolder(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        Uri tree = data != null ? data.getData() : null;
        if (tree == null) {
            call.reject("No folder chosen");
            return;
        }
        try {
            getContext().getContentResolver().takePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION);
        } catch (Exception ignored) {
        }
        JSObject o = new JSObject();
        o.put("uri", tree.toString());
        o.put("name", tree.getLastPathSegment() == null ? "" : tree.getLastPathSegment().replaceAll("^.*[:/]", ""));
        call.resolve(o);
    }

    /** Every audio file under the folder: [{ uri, name, dir, size }] (dir = path inside the folder). */
    @PluginMethod
    public void scan(PluginCall call) {
        String root = call.getString("uri");
        if (root == null || root.isEmpty()) {
            call.reject("Missing folder");
            return;
        }
        getBridge().execute(() -> {
            try {
                Uri tree = Uri.parse(root);
                JSArray files = new JSArray();
                JSArray covers = new JSArray();
                walk(tree, DocumentsContract.getTreeDocumentId(tree), "", files, covers, 0);
                JSObject o = new JSObject();
                o.put("files", files);
                o.put("covers", covers);
                call.resolve(o);
            } catch (SecurityException e) {
                call.reject("AudioYam lost access to that folder — choose it again");
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    /**
     * How much of some files has arrived, and whether they are complete. Torrent apps reserve a
     * file's full size at the start and fill it in as pieces arrive, so the size says nothing;
     * instead small blocks spread evenly through each file are read (always including the very
     * end) — a block that is nothing but zero bytes hasn't arrived yet. Real audio and ebooks never
     * have 16 KB of zeros (every MP3 / AAC / FLAC frame has a header). About 120 blocks in all,
     * shared out by file size (under 2 MB read). Resolves { complete, fraction (0–1), missing }.
     */
    @PluginMethod
    public void filled(PluginCall call) {
        JSArray uris = call.getArray("uris");
        if (uris == null) {
            call.reject("Missing files");
            return;
        }
        final int budget = Math.max(7, Math.min(400, call.getInt("samples", 120)));
        getBridge().execute(() -> {
            final int BLOCK = 16384;
            byte[] buf = new byte[BLOCK];
            boolean complete = true;
            int missing = 0;
            try {
                ContentResolver cr = getContext().getContentResolver();
                int n = uris.length();
                long[] sizes = new long[n];
                long total = 0;
                // Sizes first, to share the blocks out.
                for (int i = 0; i < n; i++) {
                    try (android.os.ParcelFileDescriptor pfd = cr.openFileDescriptor(Uri.parse(uris.getString(i)), "r")) {
                        sizes[i] = pfd != null ? pfd.getStatSize() : -1;
                    } catch (java.io.FileNotFoundException e) {
                        sizes[i] = -1;
                    }
                    if (sizes[i] < 0) missing++;
                    else total += sizes[i];
                }
                double got = 0;
                for (int i = 0; i < n; i++) {
                    long size = sizes[i];
                    if (size < 0) { complete = false; continue; }
                    if (size < BLOCK * 2L) { if (size == 0) complete = false; else got += size; continue; }
                    int samples = (int) Math.max(3, Math.min(60, Math.round(budget * (double) size / Math.max(1, total))));
                    int filledBlocks = 0;
                    try (android.os.ParcelFileDescriptor pfd = cr.openFileDescriptor(Uri.parse(uris.getString(i)), "r");
                         java.io.FileInputStream in = new java.io.FileInputStream(pfd.getFileDescriptor())) {
                        java.nio.channels.FileChannel ch = in.getChannel();
                        for (int k = 0; k < samples; k++) {
                            long at = k == samples - 1 ? size - BLOCK : (size - BLOCK) * k / (samples - 1);
                            java.nio.ByteBuffer bb = java.nio.ByteBuffer.wrap(buf);
                            int read = 0;
                            while (bb.hasRemaining()) {
                                int r = ch.read(bb, at + read);
                                if (r <= 0) break;
                                read += r;
                            }
                            boolean zeros = true;
                            for (int j = 0; j < read; j++) if (buf[j] != 0) { zeros = false; break; }
                            if (read > 0 && !zeros) filledBlocks++;
                        }
                    } catch (Exception e) {
                        filledBlocks = 0;
                    }
                    if (filledBlocks < samples) complete = false;
                    got += size * (double) filledBlocks / samples;
                }
                JSObject o = new JSObject();
                o.put("complete", complete && missing == 0);
                o.put("fraction", total > 0 ? Math.min(1.0, got / total) : 0);
                o.put("missing", missing);
                call.resolve(o);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    /**
     * A book's cover as a small JPEG in the app's cache: the folder's cover image if
     * given, else the art built into the audio file. Resolves { path } ("" = none).
     */
    @PluginMethod
    public void cover(PluginCall call) {
        String image = call.getString("image", "");
        String audio = call.getString("audio", "");
        String pdf = call.getString("pdf", "");
        String data = call.getString("data", "");
        String key = call.getString("key", "cover");
        // An audiobook's cover: made square (the whole cover on a blur of itself), so the player,
        // lock screen and car show the file's own art instead of cropping it or looking online.
        boolean square = Boolean.TRUE.equals(call.getBoolean("square", false));
        getBridge().execute(() -> {
            JSObject o = new JSObject();
            try {
                java.io.File dir = new java.io.File(getContext().getCacheDir(), "local-covers");
                //noinspection ResultOfMethodCallIgnored
                dir.mkdirs();
                String base = key.replaceAll("[^A-Za-z0-9_-]", "_");
                java.io.File out = new java.io.File(dir, base + ".jpg");
                // A squared cover also keeps the cover as it is in the file (tall or wide), which the
                // player shows whole (7 Dec): { path, whole }.
                java.io.File wholeOut = new java.io.File(dir, base + "_whole.jpg");
                if (out.length() > 0 && (!square || wholeOut.length() > 0)) {
                    o.put("path", out.getAbsolutePath());
                    if (square) o.put("whole", wholeOut.getAbsolutePath());
                    call.resolve(o);
                    return;
                }
                android.graphics.Bitmap bmp = null;
                if (!image.isEmpty()) {
                    try (java.io.InputStream in = getContext().getContentResolver().openInputStream(Uri.parse(image))) {
                        bmp = decodeSmall(readAll(in));
                    } catch (Exception ignored) {
                    }
                }
                if (bmp == null && !audio.isEmpty()) {
                    android.media.MediaMetadataRetriever r = new android.media.MediaMetadataRetriever();
                    try {
                        r.setDataSource(getContext(), Uri.parse(audio));
                        byte[] art = r.getEmbeddedPicture();
                        if (art != null) bmp = decodeSmall(art);
                    } catch (Exception ignored) {
                    } finally {
                        try {
                            r.release();
                        } catch (Exception ignored) {
                        }
                    }
                }
                // An ebook's own cover image (found inside the EPUB by the app).
                if (bmp == null && !data.isEmpty()) {
                    try {
                        bmp = decodeSmall(android.util.Base64.decode(data, android.util.Base64.DEFAULT));
                    } catch (Exception ignored) {
                    }
                }
                // A PDF: its first page.
                if (bmp == null && !pdf.isEmpty()) bmp = pdfFirstPage(pdf);
                if (bmp != null && square) {
                    try (java.io.FileOutputStream fw = new java.io.FileOutputStream(wholeOut)) {
                        bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 88, fw);
                        o.put("whole", wholeOut.getAbsolutePath());
                    } catch (Exception ignored) {
                    }
                    bmp = squared(bmp);
                }
                if (bmp == null) {
                    o.put("path", "");
                } else {
                    try (java.io.FileOutputStream fo = new java.io.FileOutputStream(out)) {
                        bmp.compress(android.graphics.Bitmap.CompressFormat.JPEG, 85, fo);
                    }
                    o.put("path", out.getAbsolutePath());
                }
                call.resolve(o);
            } catch (Exception e) {
                o.put("path", "");
                call.resolve(o);
            }
        });
    }

    private android.graphics.Bitmap pdfFirstPage(String uri) {
        android.os.ParcelFileDescriptor fd = null;
        android.graphics.pdf.PdfRenderer r = null;
        try {
            fd = uri.startsWith("/")
                ? android.os.ParcelFileDescriptor.open(new java.io.File(uri), android.os.ParcelFileDescriptor.MODE_READ_ONLY)
                : getContext().getContentResolver().openFileDescriptor(Uri.parse(uri), "r");
            if (fd == null) return null;
            r = new android.graphics.pdf.PdfRenderer(fd);
            if (r.getPageCount() == 0) return null;
            android.graphics.pdf.PdfRenderer.Page page = r.openPage(0);
            int w = 400;
            int h = Math.max(1, Math.round(w * (float) page.getHeight() / Math.max(1, page.getWidth())));
            android.graphics.Bitmap bmp = android.graphics.Bitmap.createBitmap(w, h, android.graphics.Bitmap.Config.ARGB_8888);
            bmp.eraseColor(android.graphics.Color.WHITE);
            page.render(bmp, null, null, android.graphics.pdf.PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY);
            page.close();
            return bmp;
        } catch (Exception e) {
            return null;
        } finally {
            try {
                if (r != null) r.close();
            } catch (Exception ignored) {
            }
            try {
                if (fd != null) fd.close();
            } catch (Exception ignored) {
            }
        }
    }

    private static byte[] readAll(java.io.InputStream in) throws java.io.IOException {
        java.io.ByteArrayOutputStream b = new java.io.ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
    }

    /**
     * A tall (or wide) cover made square: the whole cover centred on a blurred, darkened copy of
     * itself filling the square. Already square (within ~12%): left as it is.
     */
    static android.graphics.Bitmap squared(android.graphics.Bitmap src) {
        int w = src.getWidth(), h = src.getHeight();
        if (w <= 0 || h <= 0) return src;
        float ratio = (float) w / h;
        if (ratio > 0.88f && ratio < 1.14f) return src;
        int side = Math.min(600, Math.max(w, h));
        android.graphics.Bitmap out = android.graphics.Bitmap.createBitmap(side, side, android.graphics.Bitmap.Config.ARGB_8888);
        android.graphics.Canvas c = new android.graphics.Canvas(out);
        android.graphics.Paint p = new android.graphics.Paint(android.graphics.Paint.FILTER_BITMAP_FLAG);
        // Background: the cover shrunk to a few pixels and stretched back up — a cheap, soft blur.
        float fill = Math.max((float) side / w, (float) side / h);
        int tw = Math.max(1, Math.round(w * fill / 24f)), th = Math.max(1, Math.round(h * fill / 24f));
        android.graphics.Bitmap tiny = android.graphics.Bitmap.createScaledBitmap(src, tw, th, true);
        android.graphics.Bitmap blur = android.graphics.Bitmap.createScaledBitmap(tiny, Math.round(w * fill), Math.round(h * fill), true);
        c.drawBitmap(blur, (side - blur.getWidth()) / 2f, (side - blur.getHeight()) / 2f, p);
        c.drawColor(0x40000000);
        // The whole cover, fitted.
        float fit = Math.min((float) side / w, (float) side / h);
        int fw = Math.round(w * fit), fh = Math.round(h * fit);
        android.graphics.Rect dst = new android.graphics.Rect((side - fw) / 2, (side - fh) / 2, (side - fw) / 2 + fw, (side - fh) / 2 + fh);
        c.drawBitmap(src, null, dst, p);
        return out;
    }

    /** Decode at most ~500 px wide, so covers stay small. */
    private static android.graphics.Bitmap decodeSmall(byte[] data) {
        android.graphics.BitmapFactory.Options o = new android.graphics.BitmapFactory.Options();
        o.inJustDecodeBounds = true;
        android.graphics.BitmapFactory.decodeByteArray(data, 0, data.length, o);
        int scale = 1;
        while (o.outWidth / (scale * 2) >= 500) scale *= 2;
        android.graphics.BitmapFactory.Options d = new android.graphics.BitmapFactory.Options();
        d.inSampleSize = scale;
        return android.graphics.BitmapFactory.decodeByteArray(data, 0, data.length, d);
    }

    private void walk(Uri tree, String docId, String dir, JSArray files, JSArray covers, int depth) {
        if (depth > 6 || files.length() >= MAX_FILES) return;
        ContentResolver cr = getContext().getContentResolver();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, docId);
        String[] cols = { DocumentsContract.Document.COLUMN_DOCUMENT_ID, DocumentsContract.Document.COLUMN_DISPLAY_NAME, DocumentsContract.Document.COLUMN_MIME_TYPE, DocumentsContract.Document.COLUMN_SIZE, DocumentsContract.Document.COLUMN_LAST_MODIFIED };
        try (Cursor c = cr.query(children, cols, null, null, null)) {
            if (c == null) return;
            while (c.moveToNext()) {
                String id = c.getString(0);
                String name = c.getString(1);
                String mime = c.getString(2);
                long size = c.isNull(3) ? 0 : c.getLong(3);
                // When the file was added / changed: phone books newest first.
                long modified = c.isNull(4) ? 0 : c.getLong(4);
                if (name == null || name.startsWith(".")) continue;
                if (DocumentsContract.Document.MIME_TYPE_DIR.equals(mime)) {
                    walk(tree, id, dir.isEmpty() ? name : dir + "/" + name, files, covers, depth + 1);
                } else if (AUDIO.matcher(name).matches() || EBOOK.matcher(name).matches()) {
                    JSObject f = new JSObject();
                    f.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                    f.put("name", name);
                    f.put("dir", dir);
                    f.put("size", size);
                    f.put("modified", modified);
                    files.put(f);
                } else if (IMAGE.matcher(name).matches()) {
                    JSObject f = new JSObject();
                    f.put("uri", DocumentsContract.buildDocumentUriUsingTree(tree, id).toString());
                    f.put("dir", dir);
                    covers.put(f);
                }
            }
        }
    }
}
