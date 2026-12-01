package app.inkwell.books;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Microsoft Edge "Read aloud" neural voices: natural, fast, no key, no quota.
 * Needs internet. A port of the protocol used by the edge-tts package (same as
 * the Paper to Audio app). Unofficial: Microsoft could change or block it.
 */
public final class EdgeTts {

    private EdgeTts() {}

    private static final String TOKEN = "6A5AA1D4EAFF4E9FB37E23D68491D6F4";
    private static final String BASE = "speech.platform.bing.com/consumer/speech/synthesize/readaloud";
    // Microsoft moved to a new token ("v2", Oct 2026; see EdgeToken). If it ever refuses that,
    // the old one is tried before giving up on Microsoft voices.
    private static final String CHROMIUM = "143.0.3650.75";
    private static volatile boolean useV1 = false;
    private static volatile boolean triedOther = false;
    private static final String USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0";
    private static final long WIN_EPOCH = 11644473600L;
    /** Characters per request: well under the service's 4096-byte limit once escaped. */
    private static final int PIECE_CHARS = 1200;

    /** Overridable so the protocol can be tested against a local server. */
    static String socketBase = "wss://" + BASE;

    private static final OkHttpClient client = new OkHttpClient.Builder()
        // Short: if Microsoft's service doesn't connect quickly, fall back to the offline
        // voice instead of leaving the listener waiting.
        .connectTimeout(7, TimeUnit.SECONDS)
        .readTimeout(20, TimeUnit.SECONDS)
        .build();

    /** Corrects for a phone clock that is off; the token is time-based. */
    private static volatile long skewSeconds = 0;

    static String secMsGec() {
        long t = System.currentTimeMillis() / 1000 + skewSeconds + WIN_EPOCH;
        t -= t % 300;
        long ticks = t * 10_000_000L;
        if (!useV1) return EdgeToken.forText(ticks + TOKEN);
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest((ticks + TOKEN).getBytes("US-ASCII"));
            StringBuilder sb = new StringBuilder();
            for (byte b : d) sb.append(String.format(Locale.US, "%02X", b));
            return sb.toString();
        } catch (Exception e) {
            throw new RuntimeException(e);
        }
    }

    private static String muid() {
        return UUID.randomUUID().toString().replace("-", "").toUpperCase(Locale.US);
    }

    private static String jsDate() {
        SimpleDateFormat f = new SimpleDateFormat("EEE MMM dd yyyy HH:mm:ss 'GMT+0000 (Coordinated Universal Time)'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date());
    }

    private static void adjustSkew(Response response) {
        if (response == null) return;
        String date = response.header("Date");
        if (date == null) return;
        try {
            Date server = new SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US).parse(date);
            if (server != null) skewSeconds = (server.getTime() - System.currentTimeMillis()) / 1000;
        } catch (Exception ignored) {
        }
    }

    static String escape(String text) {
        StringBuilder sb = new StringBuilder(text.length() + 16);
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c == '&') sb.append("&amp;");
            else if (c == '<') sb.append("&lt;");
            else if (c == '>') sb.append("&gt;");
            // The service rejects most control characters.
            else if (c <= 8 || c == 11 || c == 12 || (c >= 14 && c <= 31)) sb.append(' ');
            else sb.append(c);
        }
        return sb.toString();
    }

    /** The MP3 payload of a binary frame, or null if it isn't audio. */
    static byte[] audioPayload(byte[] frame) {
        if (frame.length < 2) return null;
        int headerLength = ((frame[0] & 0xff) << 8) | (frame[1] & 0xff);
        if (2 + headerLength > frame.length) return null;
        String headers = new String(frame, 2, headerLength, java.nio.charset.StandardCharsets.UTF_8);
        if (!headers.contains("Path:audio\r\n") && !headers.endsWith("Path:audio")) return null;
        byte[] out = new byte[frame.length - 2 - headerLength];
        System.arraycopy(frame, 2 + headerLength, out, 0, out.length);
        return out;
    }

    /** Split long text at sentence ends, then spaces, so each request stays small. */
    static List<String> splitLong(String text, int max) {
        List<String> out = new ArrayList<>();
        String t = text.trim();
        while (t.length() > max) {
            int cut = -1;
            for (int i = max; i > max / 2; i--) {
                char c = t.charAt(i - 1);
                if ((c == '.' || c == '!' || c == '?' || c == ';') && Character.isWhitespace(t.charAt(i))) {
                    cut = i;
                    break;
                }
            }
            if (cut < 0) cut = t.lastIndexOf(' ', max);
            if (cut <= 0) cut = max;
            out.add(t.substring(0, cut).trim());
            t = t.substring(cut).trim();
        }
        if (!t.isEmpty()) out.add(t);
        return out;
    }

    /** A word and when it's spoken (ms from the start of the audio): read aloud lights each word. */
    public static final class Word {
        public final long ms;
        public final String text;

        Word(long ms, String text) {
            this.ms = ms;
            this.text = text;
        }
    }

    /** MP3 audio (24 kHz mono) for [text]. ratePercent is -50..+200. */
    public static byte[] synthesize(String text, String voice, int ratePercent) throws IOException {
        return synthesize(text, voice, ratePercent, null);
    }

    /** The same, also filling [words] (when given) with each word's time. */
    public static byte[] synthesize(String text, String voice, int ratePercent, List<Word> words) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        for (String piece : splitLong(text, PIECE_CHARS)) {
            byte[] b;
            // 48 kbit/s MP3: 6 bytes a millisecond, so the pieces before this one last out.size() / 6 ms.
            long base = out.size() / 6;
            List<Word> got = words == null ? null : new ArrayList<>();
            try {
                // A connection that stalls is dropped quickly and tried once more on a new
                // one, instead of leaving a long silence between paragraphs.
                b = synthesizePiece(piece, voice, ratePercent, true, 10, got);
            } catch (IOException e) {
                if (String.valueOf(e.getMessage()).contains("no audio") || "Stopped".equals(e.getMessage())) throw e;
                if (got != null) got.clear();
                b = synthesizePiece(piece, voice, ratePercent, true, 20, got);
            }
            if (got != null) synchronized (got) {
                for (Word w : got) words.add(new Word(base + w.ms, w.text));
            }
            out.write(b);
        }
        return out.toByteArray();
    }

    private static List<Word> clear(List<Word> words) {
        if (words != null) synchronized (words) {
            words.clear();
        }
        return words;
    }

    /** Word boundaries from an "audio.metadata" message. */
    private static void readWords(String msg, List<Word> words) {
        int k = msg.indexOf("\r\n\r\n");
        if (k < 0) return;
        try {
            org.json.JSONArray meta = new org.json.JSONObject(msg.substring(k + 4)).optJSONArray("Metadata");
            if (meta == null) return;
            for (int i = 0; i < meta.length(); i++) {
                org.json.JSONObject m = meta.optJSONObject(i);
                if (m == null || !"WordBoundary".equals(m.optString("Type"))) continue;
                org.json.JSONObject d = m.optJSONObject("Data");
                if (d == null) continue;
                org.json.JSONObject t = d.optJSONObject("text");
                String w = t != null ? t.optString("Text", "") : "";
                if (w.isEmpty()) continue;
                synchronized (words) {
                    words.add(new Word(d.optLong("Offset", 0) / 10000L, w)); // 100-ns ticks
                }
            }
        } catch (Exception ignored) {
        }
    }

    private static byte[] synthesizePiece(String text, String voice, int ratePercent, boolean retryOnAuth, int timeoutSec, List<Word> words) throws IOException {
        Request request = new Request.Builder()
            .url(socketBase + "/edge/v1?TrustedClientToken=" + TOKEN + "&ConnectionId=" + muid().toLowerCase(Locale.US)
                + "&Sec-MS-GEC=" + secMsGec() + "&Sec-MS-GEC-Version=" + (useV1 ? "1-" : "2-") + CHROMIUM)
            .header("Pragma", "no-cache")
            .header("Cache-Control", "no-cache")
            .header("Origin", "chrome-extension://jdiccldimpdaibmpdkjnbmckianbfold")
            .header("User-Agent", USER_AGENT)
            .header("Accept-Language", "en-US,en;q=0.9")
            .header("Cookie", "muid=" + muid() + ";")
            .build();

        final ByteArrayOutputStream audio = new ByteArrayOutputStream();
        final long[] lastAudio = {0};
        final boolean[] ended = {false};
        final CountDownLatch done = new CountDownLatch(1);
        final Throwable[] failure = {null};
        final Response[] failedResponse = {null};
        final String rate = ratePercent >= 0 ? "+" + ratePercent + "%" : ratePercent + "%";

        WebSocket ws = client.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(WebSocket webSocket, Response response) {
                webSocket.send("X-Timestamp:" + jsDate() + "\r\n"
                    + "Content-Type:application/json; charset=utf-8\r\n"
                    + "Path:speech.config\r\n\r\n"
                    + "{\"context\":{\"synthesis\":{\"audio\":{\"metadataoptions\":{"
                    + "\"sentenceBoundaryEnabled\":\"true\",\"wordBoundaryEnabled\":\"" + (words != null) + "\"},"
                    + "\"outputFormat\":\"audio-24khz-48kbitrate-mono-mp3\"}}}}\r\n");
                String ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='en-US'>"
                    + "<voice name='" + voice + "'><prosody pitch='+0Hz' rate='" + rate + "' volume='+0%'>"
                    + escape(text) + "</prosody></voice></speak>";
                webSocket.send("X-RequestId:" + muid().toLowerCase(Locale.US) + "\r\n"
                    + "Content-Type:application/ssml+xml\r\n"
                    + "X-Timestamp:" + jsDate() + "Z\r\n" // the trailing Z matches what Edge sends
                    + "Path:ssml\r\n\r\n" + ssml);
            }

            @Override
            public void onMessage(WebSocket webSocket, String msg) {
                if (words != null && msg.contains("Path:audio.metadata")) readWords(msg, words);
                if (msg.contains("Path:turn.end")) {
                    ended[0] = true;
                    webSocket.close(1000, null);
                    done.countDown();
                }
            }

            @Override
            public void onMessage(WebSocket webSocket, ByteString bytes) {
                byte[] payload = audioPayload(bytes.toByteArray());
                if (payload != null) synchronized (audio) {
                    audio.write(payload, 0, payload.length);
                    lastAudio[0] = System.currentTimeMillis();
                }
            }

            @Override
            public void onFailure(WebSocket webSocket, Throwable t, Response response) {
                failure[0] = t;
                failedResponse[0] = response;
                done.countDown();
            }

            @Override
            public void onClosed(WebSocket webSocket, int code, String reason) {
                done.countDown();
            }
        });

        try {
            // Normally the service says "turn.end". If that is late but the audio has
            // stopped coming for a moment, the piece is complete: don't sit waiting.
            long deadline = System.currentTimeMillis() + timeoutSec * 1000L;
            boolean finished = false;
            while (!finished) {
                finished = done.await(250, TimeUnit.MILLISECONDS);
                if (finished) break;
                long now = System.currentTimeMillis();
                long last;
                synchronized (audio) {
                    last = audio.size() > 0 ? lastAudio[0] : 0;
                }
                if (last > 0 && now - last > 6000) {
                    ws.close(1000, null);
                    break;
                }
                if (now > deadline) {
                    ws.cancel();
                    if (last > 0) break; // keep what arrived
                    throw new IOException("The voice service timed out");
                }
            }
        } catch (InterruptedException e) {
            ws.cancel();
            throw new IOException("Stopped");
        }
        Integer code = failedResponse[0] != null ? failedResponse[0].code() : null;
        if (code != null && code == 403 && retryOnAuth) {
            adjustSkew(failedResponse[0]);
            return synthesizePiece(text, voice, ratePercent, false, timeoutSec, clear(words));
        }
        // Refused even with the clock corrected: try the other token kind once (and keep it if it works).
        if (code != null && code == 403 && !triedOther) {
            triedOther = true;
            useV1 = !useV1;
            try {
                return synthesizePiece(text, voice, ratePercent, false, timeoutSec, clear(words));
            } catch (IOException e) {
                useV1 = !useV1;
                throw e;
            }
        }
        if (failure[0] != null) throw new IOException(code != null ? "Voice service error (HTTP " + code + ")" : String.valueOf(failure[0].getMessage()), failure[0]);
        byte[] bytes;
        synchronized (audio) {
            bytes = audio.toByteArray();
        }
        if (bytes.length == 0) throw new IOException("The voice service returned no audio");
        // Cut off before "turn.end" (a slow or stalling connection): on the first go, ask again
        // instead of playing only the paragraph's first line and jumping on (r/Audiohubapp, 1 Dec).
        if (!ended[0] && timeoutSec <= 10) throw new IOException("The voice service stopped early");
        return bytes;
    }
}
