package app.inkwell.books;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MediaMetadata;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.PlaybackParameters;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.HttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.extractor.DefaultExtractorsFactory;
import androidx.media3.session.MediaSession;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.HashMap;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import java.util.Iterator;
import java.util.Map;

/**
 * Native audiobook player (Media3 / ExoPlayer). Plays any http(s) source —
 * including plain-http LAN servers, large .m4b files and debrid links — with a
 * background service, notification and lock-screen controls.
 *
 * Events: "state", "progress", "ended", "error", "remote".
 */
@OptIn(markerClass = UnstableApi.class)
@CapacitorPlugin(name = "InkwellPlayer")
public class InkwellPlayerPlugin extends Plugin {

    private static final Map<String, String> requestHeaders = new HashMap<>();
    private static final String UA = "Inkwell/1.2 (Android) ExoPlayer";
    private static OkHttpClient audioClient;

    private static synchronized OkHttpClient audioHttp() {
        if (audioClient == null) {
            audioClient = new OkHttpClient.Builder()
                .connectTimeout(20, TimeUnit.SECONDS)
                .readTimeout(30, TimeUnit.SECONDS)
                .followRedirects(true)
                .followSslRedirects(true)
                .connectionPool(new okhttp3.ConnectionPool(4, 5, TimeUnit.MINUTES))
                .build();
        }
        return audioClient;
    }

    /** Read one byte range and throw it away (the server gets the file ready; the connection stays open). */
    private static long warmRange(String url, Map<String, String> headers, String range) throws Exception {
        Request.Builder b = new Request.Builder().url(url).header("User-Agent", UA).header("Range", range);
        for (Map.Entry<String, String> h : headers.entrySet()) b.header(h.getKey(), h.getValue());
        try (Response r = audioHttp().newCall(b.build()).execute()) {
            long total = -1;
            String cr = r.header("Content-Range"); // bytes 0-65535/123456789
            if (cr != null && cr.contains("/")) {
                try { total = Long.parseLong(cr.substring(cr.lastIndexOf('/') + 1).trim()); } catch (NumberFormatException ignored) {}
            }
            if (r.body() != null) {
                java.io.InputStream in = r.body().byteStream();
                byte[] buf = new byte[16384];
                long left = 700_000; // never more than this, even if the server ignores Range
                int n;
                while (left > 0 && (n = in.read(buf)) > 0) left -= n;
            }
            return total;
        }
    }

    /**
     * Warm a file up before play is pressed: its first 64 KB, and for M4B / MP4 its last 512 KB (where many keep
     * their index). Under 0.6 MB, on a background thread; failures are silent (play works as before).
     */
    @PluginMethod
    public void warm(PluginCall call) {
        String url = call.getString("url");
        boolean tail = call.getBoolean("tail", false);
        JSObject hs = call.getObject("headers", new JSObject());
        Map<String, String> headers = new HashMap<>();
        Iterator<String> keys = hs.keys();
        while (keys.hasNext()) { String k = keys.next(); headers.put(k, hs.optString(k)); }
        call.resolve();
        if (url == null || !url.startsWith("http")) return;
        new Thread(() -> {
            try {
                long total = warmRange(url, headers, "bytes=0-65535");
                if (tail && total > 2_000_000) warmRange(url, headers, "bytes=" + (total - 524_288) + "-");
            } catch (Exception ignored) {}
        }, "audio-warm").start();
    }

    private final Handler main = new Handler(Looper.getMainLooper());
    // The running app (for Android Auto: a book picked in the car is prepared by the app).
    private static InkwellPlayerPlugin instance;
    private ExoPlayer player;
    private MediaSession session;
    private boolean ticking = false;
    /** The app is out of sight (MainActivity): report the place every 3 s instead of 0.5 s. */
    static volatile boolean away = false;

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            if (player == null) {
                ticking = false;
                return;
            }
            emitProgress();
            if (player.isPlaying()) {
                main.postDelayed(this, away ? 3000 : 500);
            } else {
                ticking = false;
            }
        }
    };

    // ---------------------------------------------------------------- setup

    private void ensurePlayer() {
        if (player != null) return;

        // One OkHttp client for the player and warm() (owner, 2 Jan: starts 3 s one time, 9 s another): the
        // connection warm() opened to TorBox / Real-Debrid is reused when play is pressed, and M4B's jumps
        // (start, index at the end, your place) go over the same connection instead of three new ones.
        OkHttpDataSource.Factory http = new OkHttpDataSource.Factory(audioHttp())
            .setUserAgent(UA);
        DataSource.Factory upstream = new DefaultDataSource.Factory(getContext(), http);
        DataSource.Factory withHeaders = new ResolvingDataSource.Factory(upstream, dataSpec -> {
            if (requestHeaders.isEmpty()) return dataSpec;
            return dataSpec.withAdditionalHeaders(new HashMap<>(requestHeaders));
        });

        // Seek by bitrate in big MP3s without a seek table, so resuming mid-book
        // doesn't have to read the file from the start.
        DefaultExtractorsFactory extractors = new DefaultExtractorsFactory().setConstantBitrateSeekingEnabled(true).setConstantBitrateSeekingAlwaysEnabled(true);
        // Start after 1 s of audio (2 s after a stall), then keep up to 10 minutes loaded:
        // audio is small (~1 MB a minute at most), and a long lead rides out patchy mobile data.
        DefaultLoadControl loadControl = new DefaultLoadControl.Builder()
            .setBufferDurationsMs(30000, 600000, 1000, 2000)
            .setPrioritizeTimeOverSizeThresholds(true)
            .build();

        player = new ExoPlayer.Builder(getContext())
            .setMediaSourceFactory(new DefaultMediaSourceFactory(withHeaders, extractors))
            .setLoadControl(loadControl)
            .setAudioAttributes(
                new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(),
                true
            )
            .setHandleAudioBecomingNoisy(true)
            .setWakeMode(C.WAKE_MODE_NETWORK)
            .build();

        player.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                emitState();
                PlayerWidget.setPlaying(getContext(), isPlaying);
                updateSleepWatch(isPlaying);
                if (isPlaying && !ticking) {
                    ticking = true;
                    main.post(tick);
                }
            }

            @Override
            public void onPlaybackStateChanged(int state) {
                emitState();
                if (state == Player.STATE_READY) {
                    emitProgress();
                    if (boostMb > 0) applyBoost();
                    if (eqOn() || levelStep > 0) applyEq();
                }
                if (state == Player.STATE_ENDED) notifyListeners("ended", new JSObject());
            }

            // (no @Override: present in Player.Listener on current Media3, harmless otherwise)
            public void onAudioSessionIdChanged(int audioSessionId) {
                applyBoost();
                applyEq();
            }

            @Override
            public void onMediaItemTransition(MediaItem mediaItem, int reason) {
                // Moved on to a queued part by itself: tell the app which one.
                if (reason == Player.MEDIA_ITEM_TRANSITION_REASON_AUTO) {
                    JSObject o = new JSObject();
                    o.put("item", player.getCurrentMediaItemIndex());
                    notifyListeners("advanced", o);
                    emitProgress();
                }
            }

            @Override
            public void onPlaybackSuppressionReasonChanged(int reason) {
                emitState();
            }

            @Override
            public void onPlayWhenReadyChanged(boolean playWhenReady, int reason) {
                emitState();
            }

            @Override
            public void onPlayerError(@NonNull PlaybackException error) {
                JSObject o = new JSObject();
                o.put("code", error.getErrorCodeName());
                o.put("message", describe(error));
                notifyListeners("error", o);
            }
        });

        // Headset / notification / lock-screen "next" and "previous" become
        // skip forward / back in the web layer (chapters are handled in-app).
        Player forwarding = new ForwardingPlayer(player) {
            @Override
            public Player.Commands getAvailableCommands() {
                return super.getAvailableCommands()
                    .buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM)
                    .add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .build();
            }

            @Override
            public boolean isCommandAvailable(int command) {
                return command == Player.COMMAND_SEEK_TO_NEXT ||
                    command == Player.COMMAND_SEEK_TO_PREVIOUS ||
                    command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM ||
                    command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM ||
                    super.isCommandAvailable(command);
            }

            // A book the car asked for was just loaded by the app: the session would set the same
            // items again (and start over) — keep what's playing.
            @Override
            public void setMediaItems(@NonNull java.util.List<MediaItem> items, int startIndex, long startPositionMs) {
                if (CarLibrary.takeSkip()) return;
                super.setMediaItems(items, startIndex, startPositionMs);
            }

            @Override
            public void seekToNext() {
                skipBy(skipForwardS, "next");
            }

            @Override
            public void seekToNextMediaItem() {
                skipBy(skipForwardS, "next");
            }

            @Override
            public void seekToPrevious() {
                skipBy(-skipBackS, "previous");
            }

            @Override
            public void seekToPreviousMediaItem() {
                skipBy(-skipBackS, "previous");
            }

            // While the app prepares a book the car picked, the car sees "loading" and the
            // book's name — not an empty, stopped player ("Media isn't available").
            @Override
            public int getPlaybackState() {
                int st = super.getPlaybackState();
                return carLoading != null && (st == Player.STATE_IDLE || st == Player.STATE_ENDED) ? Player.STATE_BUFFERING : st;
            }

            @Override
            public boolean getPlayWhenReady() {
                return carLoading != null || super.getPlayWhenReady();
            }

            @NonNull
            @Override
            public MediaMetadata getMediaMetadata() {
                MediaMetadata m = carLoading;
                return m != null && super.getMediaItemCount() == 0 ? m : super.getMediaMetadata();
            }
        };

        Intent open = new Intent(getContext(), MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent activity = PendingIntent.getActivity(
            getContext(),
            0,
            open,
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT
        );

        // A library session: the same player, also browsable from Android Auto (CarLibrary).
        androidx.media3.session.MediaLibraryService.MediaLibrarySession lib =
            new androidx.media3.session.MediaLibraryService.MediaLibrarySession.Builder(getContext(), forwarding, new CarLibrary(getContext()))
                .setSessionActivity(activity)
                // Bluetooth crash (#18): every playback-state update makes Bluetooth, the car and the
                // lock screen re-read the whole metadata. No position-only update every 3 s while
                // playing (controllers work the position out from the speed), and covers kept small.
                .setPeriodicPositionUpdateEnabled(false)
                .setBitmapLoader(smallCovers(getContext()))
                .build();
        session = lib;
        PlaybackService.useAppSession(lib); // the car-only player (app was closed) steps aside
        getContext().startService(new Intent(getContext(), PlaybackService.class));
    }

    private static String describe(PlaybackException error) {
        Throwable cause = error.getCause();
        while (cause != null) {
            if (cause instanceof HttpDataSource.InvalidResponseCodeException) {
                int code = ((HttpDataSource.InvalidResponseCodeException) cause).responseCode;
                if (code == 401 || code == 403) return "The server refused access (HTTP " + code + "). Try signing in again.";
                if (code == 404) return "The file was not found on the server (HTTP 404).";
                return "The server answered HTTP " + code + ".";
            }
            if (cause instanceof HttpDataSource.CleartextNotPermittedException) {
                return "Plain-http connections are blocked on this device.";
            }
            if (cause instanceof HttpDataSource.HttpDataSourceException) {
                return "Could not reach the server — check your connection" +
                    (cause.getMessage() != null ? " (" + cause.getMessage() + ")" : "") + ".";
            }
            cause = cause.getCause();
        }
        switch (error.errorCode) {
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED:
            case PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED:
                return "This file format can't be played (" + error.getErrorCodeName() + ").";
            case PlaybackException.ERROR_CODE_DECODER_INIT_FAILED:
            case PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED:
                return "This audio codec isn't supported on this device.";
            default:
                return error.getMessage() != null ? error.getMessage() + " (" + error.getErrorCodeName() + ")" : error.getErrorCodeName();
        }
    }

    // --------------------------------------------------------------- events

    // Skip lengths (Settings), so the car's, headset's and lock screen's skip buttons work with
    // the app asleep: the phone seeks by itself. Crossing into another part is left to the app.
    private static volatile double skipForwardS = 30, skipBackS = 15;

    @PluginMethod
    public void setSkips(PluginCall call) {
        skipForwardS = Math.max(5, call.getDouble("forward", 30.0));
        skipBackS = Math.max(5, call.getDouble("back", 15.0));
        getContext().getSharedPreferences("carSkips", Context.MODE_PRIVATE).edit()
            .putFloat("forward", (float) skipForwardS).putFloat("back", (float) skipBackS).apply();
        call.resolve();
    }

    private void skipBy(double seconds, String action) {
        if (player == null) return;
        // Taps in quick succession add up from where the last one was headed.
        long pos = seekTarget >= 0 ? seekTarget : player.getCurrentPosition();
        long dur = player.getDuration();
        long to = pos + (long) (seconds * 1000);
        if (dur != C.TIME_UNSET && to >= 0 && to < dur - 1000) {
            seekGrouped(to);
            return;
        }
        if (to < 0 && player.getCurrentMediaItemIndex() == 0) {
            seekGrouped(0);
            return;
        }
        cancelSeek();
        remote(action);
    }

    // Seeks grouped (#18): the first one at once, then at most one more per 300 ms (to wherever
    // the last tap was headed), so a burst of taps isn't a burst of updates to Bluetooth.
    private long seekTarget = -1;
    private boolean seekWindow = false;
    private final Runnable seekLast = () -> {
        seekWindow = false;
        if (seekTarget >= 0 && player != null) {
            player.seekTo(seekTarget);
            emitProgress();
        }
        seekTarget = -1;
    };

    private void seekGrouped(long to) {
        if (seekWindow) {
            seekTarget = to;
            return;
        }
        player.seekTo(to);
        emitProgress();
        seekWindow = true;
        seekTarget = -1;
        main.postDelayed(seekLast, 300);
    }

    private void cancelSeek() {
        main.removeCallbacks(seekLast);
        seekWindow = false;
        seekTarget = -1;
    }

    // Covers for the lock screen, Bluetooth and the car: at most this many pixels a side.
    static final int ART_PX = 400;

    /** The session's picture loader, shrinking covers to ART_PX (a full-size cover is a big bitmap). */
    static androidx.media3.common.util.BitmapLoader smallCovers(Context ctx) {
        return new androidx.media3.session.CacheBitmapLoader(new androidx.media3.datasource.DataSourceBitmapLoader(
            com.google.common.util.concurrent.MoreExecutors.listeningDecorator(java.util.concurrent.Executors.newSingleThreadExecutor()),
            new DefaultDataSource.Factory(ctx), null, ART_PX));
    }

    private String lastArt = null;
    private Uri lastArtUri = null;

    /**
     * A cover's address for the session. A data: picture (the lock screen's cover since 1.0.56)
     * becomes a small JPEG file: Media3 copies the address as text into three metadata keys and
     * every queued part, and a 385 KB address re-read by Bluetooth every few seconds crashed it (#18).
     */
    private Uri artUri(String art) {
        if (art == null || art.isEmpty()) return null;
        if (!art.startsWith("data:")) return Uri.parse(art);
        if (art.equals(lastArt)) return lastArtUri;
        Uri out = null;
        try {
            File dir = new File(getContext().getCacheDir(), "lockart");
            File f = new File(dir, Integer.toHexString(art.hashCode()) + "-" + art.length() + ".jpg");
            if (!f.exists()) {
                byte[] raw = android.util.Base64.decode(art.substring(art.indexOf(',') + 1), android.util.Base64.DEFAULT);
                Bitmap b = BitmapFactory.decodeByteArray(raw, 0, raw.length);
                if (b != null) {
                    float k = Math.min(1f, ART_PX / (float) Math.max(b.getWidth(), b.getHeight()));
                    if (k < 1f) b = Bitmap.createScaledBitmap(b, Math.max(1, Math.round(b.getWidth() * k)), Math.max(1, Math.round(b.getHeight() * k)), true);
                    if (!dir.isDirectory()) dir.mkdirs();
                    File[] old = dir.listFiles();
                    if (old != null && old.length > 40) for (File o : old) o.delete(); // a few dozen covers at most
                    File tmp = new File(dir, f.getName() + ".tmp");
                    try (FileOutputStream os = new FileOutputStream(tmp)) {
                        b.compress(Bitmap.CompressFormat.JPEG, 85, os);
                    }
                    if (!tmp.renameTo(f)) tmp.delete();
                }
            }
            if (f.exists()) out = Uri.fromFile(f);
        } catch (Exception | OutOfMemoryError e) {
            out = null; // no cover beats a crash
        }
        lastArt = art;
        lastArtUri = out;
        return out;
    }

    // A book the car picked that the app is preparing: its name, shown in the car meanwhile.
    @androidx.annotation.Nullable
    static volatile MediaMetadata carLoading = null;

    /** The car is waiting for the app (title, author) — or not any more (null). */
    static void setCarLoading(@androidx.annotation.Nullable String title, @androidx.annotation.Nullable String author) {
        InkwellPlayerPlugin p = instance;
        if (p == null) return;
        p.main.post(() -> {
            carLoading = title == null ? null : new MediaMetadata.Builder().setTitle(title).setArtist(author == null ? "" : author).setSubtitle("Loading…").build();
            // Nothing playing meanwhile: a real change on the (idle) player, so the session
            // tells the car what it now reads. A book that is playing just carries on.
            ExoPlayer x = p.player;
            if (x == null) return;
            int st = x.getPlaybackState();
            if (st != Player.STATE_IDLE && st != Player.STATE_ENDED) return;
            x.setPlayWhenReady(title == null);
            x.setPlayWhenReady(title != null);
        });
    }

    /** Playing, or the car connected lately: keep the app's page awake with the screen off. */
    static boolean wantsAwake() {
        InkwellPlayerPlugin p = instance;
        if (p == null) return false;
        return (p.player != null && p.player.getPlayWhenReady()) || System.currentTimeMillis() - PlaybackService.carSeenAt < 6 * 3600 * 1000L;
    }

    /** Make the app's page carry on as if on screen (Android slows a hidden page to a crawl). */
    static void wake() {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) return;
        p.main.post(() -> {
            try {
                android.webkit.WebView w = p.getBridge().getWebView();
                if (w == null) return;
                w.resumeTimers();
                w.onResume();
                w.dispatchWindowVisibilityChanged(android.view.View.VISIBLE);
            } catch (Exception ignored) {}
        });
    }

    private void remote(String action) {
        JSObject o = new JSObject();
        o.put("action", action);
        notifyListeners("remote", o);
    }

    /** Last known playback position (s) and when it was read, for the transcript worker. */
    static volatile double lastPosition = 0;
    static volatile long lastPositionAt = 0;

    private JSObject snapshot() {
        JSObject o = new JSObject();
        if (player == null) return o;
        long dur = player.getDuration();
        lastPosition = player.getCurrentPosition() / 1000.0;
        lastPositionAt = System.currentTimeMillis();
        o.put("position", player.getCurrentPosition() / 1000.0);
        o.put("duration", dur == C.TIME_UNSET ? 0 : dur / 1000.0);
        o.put("buffered", player.getBufferedPosition() / 1000.0);
        o.put("playing", player.isPlaying());
        o.put("playWhenReady", player.getPlayWhenReady());
        o.put("buffering", player.getPlaybackState() == Player.STATE_BUFFERING);
        o.put("ended", player.getPlaybackState() == Player.STATE_ENDED);
        o.put("item", player.getCurrentMediaItemIndex());
        o.put("idle", player.getPlaybackState() == Player.STATE_IDLE);
        o.put("suppressed", player.getPlaybackSuppressionReason() != Player.PLAYBACK_SUPPRESSION_REASON_NONE);
        return o;
    }

    private void emitState() {
        notifyListeners("state", snapshot());
    }

    private void emitProgress() {
        notifyListeners("progress", snapshot());
    }

    // -------------------------------------------------------------- methods

    private interface PlayerAction {
        void run(PluginCall call);
    }

    private void onMain(PluginCall call, PlayerAction action) {
        main.post(() -> {
            try {
                ensurePlayer();
                action.run(call);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : e.toString());
            }
        });
    }

    @PluginMethod
    public void load(PluginCall call) {
        onMain(call, c -> {
            String url = c.getString("url");
            if (url == null || url.isEmpty()) {
                c.reject("Missing url");
                return;
            }
            requestHeaders.clear();
            JSObject headers = c.getObject("headers");
            if (headers != null) {
                Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String k = keys.next();
                    String v = headers.optString(k, null);
                    if (v != null) requestHeaders.put(k, v);
                }
            }
            MediaMetadata.Builder meta = new MediaMetadata.Builder()
                .setTitle(c.getString("title", ""))
                .setArtist(c.getString("artist", ""))
                .setAlbumTitle(c.getString("album", ""));
            Uri art = artUri(c.getString("artwork"));
            if (art != null) meta.setArtworkUri(art);
            cancelSeek(); // a new part: a seek still waiting was for the old one

            MediaItem item = new MediaItem.Builder().setUri(url).setMediaMetadata(meta.build()).build();
            double position = c.getDouble("position", 0.0);
            player.setMediaItem(item, (long) (position * 1000));
            player.setPlaybackParameters(new PlaybackParameters(c.getFloat("rate", 1f)));
            player.setVolume(1f);
            player.prepare();
            player.setPlayWhenReady(c.getBoolean("autoplay", true));
            currentBookId = c.getString("bookId", null);
            CarLibrary.loaded(player, currentBookId); // a book the car asked for: now it plays there too
            c.resolve();
        });
    }

    /** Replace what plays after the current part: [{ url, title, artist, album, artwork }]. */
    @PluginMethod
    public void queue(PluginCall call) {
        onMain(call, c -> {
            int cur = player.getCurrentMediaItemIndex();
            int count = player.getMediaItemCount();
            if (count > cur + 1) player.removeMediaItems(cur + 1, count);
            com.getcapacitor.JSArray items = c.getArray("items");
            java.util.List<MediaItem> list = new java.util.ArrayList<>();
            if (items != null) {
                for (int i = 0; i < items.length(); i++) {
                    org.json.JSONObject it = items.optJSONObject(i);
                    if (it == null) continue;
                    String url = it.optString("url", "");
                    if (url.isEmpty()) continue;
                    MediaMetadata.Builder meta = new MediaMetadata.Builder()
                        .setTitle(it.optString("title", ""))
                        .setArtist(it.optString("artist", ""))
                        .setAlbumTitle(it.optString("album", ""));
                    Uri art = artUri(it.optString("artwork", ""));
                    if (art != null) meta.setArtworkUri(art);
                    list.add(new MediaItem.Builder().setUri(url).setMediaMetadata(meta.build()).build());
                }
            }
            if (!list.isEmpty()) player.addMediaItems(list);
            c.resolve();
        });
    }

    @PluginMethod
    public void play(PluginCall call) {
        onMain(call, c -> {
            if (player.getPlaybackState() == Player.STATE_IDLE) player.prepare();
            if (player.getPlaybackState() == Player.STATE_ENDED) player.seekTo(0);
            // After a call some apps never hand audio focus back; pausing and playing
            // again makes the player ask for focus afresh instead of staying silent.
            if (player.getPlayWhenReady() && player.getPlaybackSuppressionReason() != Player.PLAYBACK_SUPPRESSION_REASON_NONE) player.pause();
            player.play();
            c.resolve();
        });
    }

    @PluginMethod
    public void pause(PluginCall call) {
        onMain(call, c -> {
            player.pause();
            c.resolve();
        });
    }

    @PluginMethod
    public void seek(PluginCall call) {
        onMain(call, c -> {
            seekGrouped((long) (c.getDouble("position", 0.0) * 1000));
            c.resolve();
        });
    }

    @PluginMethod
    public void setRate(PluginCall call) {
        onMain(call, c -> {
            player.setPlaybackParameters(new PlaybackParameters(c.getFloat("rate", 1f)));
            c.resolve();
        });
    }

    /** Skip the quiet gaps (pauses between sentences, dead air) while playing. */
    @PluginMethod
    public void setSkipSilence(PluginCall call) {
        onMain(call, c -> {
            player.setSkipSilenceEnabled(c.getBoolean("on", false));
            c.resolve();
        });
    }

    // Volume boost: a loudness enhancer on the player's audio session.
    private android.media.audiofx.LoudnessEnhancer booster;
    private int boostMb = 0; // millibels
    private int boostSession = 0;

    private void applyBoost() {
        try {
            int session = player.getAudioSessionId();
            if (boostMb <= 0) {
                if (booster != null) booster.setEnabled(false);
                return;
            }
            if (session == 0) return;
            if (booster == null || boostSession != session) {
                if (booster != null) booster.release();
                booster = new android.media.audiofx.LoudnessEnhancer(session);
                boostSession = session;
            }
            booster.setTargetGain(boostMb);
            booster.setEnabled(true);
        } catch (Exception ignored) {
            // Some phones don't offer the effect: playback simply stays at normal volume.
        }
    }

    /** Make quiet recordings louder: 0 (off) to about 10 dB. */
    @PluginMethod
    public void setBoost(PluginCall call) {
        onMain(call, c -> {
            boostMb = (int) Math.round(Math.max(0, Math.min(15, c.getDouble("db", 0.0))) * 100);
            applyBoost();
            c.resolve();
        });
    }

    // ---------------------------------------------------------- equalizer
    // Ten bands (31 Hz … 16 kHz), set per book by the app. Android 9+: DynamicsProcessing (exact
    // bands); older phones: the phone's own Equalizer, its bands set from the nearest of ours.
    static final float[] EQ_FREQ = { 31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000 };
    private final float[] eqGains = new float[10];
    private android.media.audiofx.DynamicsProcessing eqDp;
    private android.media.audiofx.Equalizer eqOld;
    private int eqSession = 0;

    // Even out loudness (Android 9+): a gentle compressor that lifts whispers and tames shouts,
    // with a limiter, in the same DynamicsProcessing as the equalizer. 0 off … 3 strong.
    private int levelStep = 0;
    // { threshold dB, ratio, make-up gain dB }
    private static final float[][] LEVELS = { { 0f, 1f, 0f }, { -24f, 2f, 4f }, { -30f, 3f, 7f }, { -36f, 4.5f, 10f } };

    private boolean eqOn() {
        for (float g : eqGains) if (Math.abs(g) > 0.05f) return true;
        return false;
    }

    /** Our curve at any frequency (straight lines between the bands, on a log scale). */
    private float eqAt(float hz) {
        if (hz <= EQ_FREQ[0]) return eqGains[0];
        for (int i = 1; i < 10; i++) {
            if (hz <= EQ_FREQ[i]) {
                double f = Math.log(hz / EQ_FREQ[i - 1]) / Math.log(EQ_FREQ[i] / EQ_FREQ[i - 1]);
                return (float) (eqGains[i - 1] + f * (eqGains[i] - eqGains[i - 1]));
            }
        }
        return eqGains[9];
    }

    private void applyEq() {
        try {
            if (player == null) return;
            int s = player.getAudioSessionId();
            boolean dp = android.os.Build.VERSION.SDK_INT >= 28;
            if (!eqOn() && !(dp && levelStep > 0)) {
                if (eqDp != null) eqDp.setEnabled(false);
                if (eqOld != null) eqOld.setEnabled(false);
                return;
            }
            if (s == 0) return;
            if (dp) {
                if (eqDp == null || eqSession != s) {
                    if (eqDp != null) eqDp.release();
                    // 10 pre-EQ bands, one compressor band (leveling) and a limiter.
                    android.media.audiofx.DynamicsProcessing.Config cfg = new android.media.audiofx.DynamicsProcessing.Config.Builder(
                        android.media.audiofx.DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION, 2, true, 10, true, 1, false, 0, true
                    ).build();
                    eqDp = new android.media.audiofx.DynamicsProcessing(0, s, cfg);
                    eqSession = s;
                }
                float top = 0;
                for (int i = 0; i < 10; i++) {
                    float cut = i == 9 ? 20000f : (float) (EQ_FREQ[i] * Math.sqrt(2));
                    eqDp.setPreEqBandAllChannelsTo(i, new android.media.audiofx.DynamicsProcessing.EqBand(true, cut, eqGains[i]));
                    top = Math.max(top, eqGains[i]);
                }
                // Some headroom, so raised bands don't crackle (the volume boost makes up for it).
                eqDp.setInputGainAllChannelsTo(-top / 2f);
                float[] lv = LEVELS[levelStep];
                boolean lvOn = levelStep > 0;
                eqDp.setMbcBandAllChannelsTo(0, new android.media.audiofx.DynamicsProcessing.MbcBand(lvOn, 20000f, 10f, 250f, lv[1], lv[0], 6f, -90f, 1f, 0f, lv[2]));
                eqDp.setLimiterAllChannelsTo(new android.media.audiofx.DynamicsProcessing.Limiter(true, lvOn, 0, 1f, 60f, 10f, -2f, 0f));
                eqDp.setEnabled(true);
            } else {
                if (eqOld == null || eqSession != s) {
                    if (eqOld != null) eqOld.release();
                    eqOld = new android.media.audiofx.Equalizer(0, s);
                    eqSession = s;
                }
                short n = eqOld.getNumberOfBands();
                short[] range = eqOld.getBandLevelRange();
                for (short b = 0; b < n; b++) {
                    int mb = Math.round(eqAt(eqOld.getCenterFreq(b) / 1000f) * 100);
                    eqOld.setBandLevel(b, (short) Math.max(range[0], Math.min(range[1], mb)));
                }
                eqOld.setEnabled(true);
            }
        } catch (Exception ignored) {
            // A phone without these effects: the book plays as recorded.
        }
    }

    /** The ten band gains in dB (−12 … +12); all zero = off. */
    @PluginMethod
    public void setEq(PluginCall call) {
        onMain(call, c -> {
            com.getcapacitor.JSArray a = c.getArray("gains", new com.getcapacitor.JSArray());
            for (int i = 0; i < 10; i++) eqGains[i] = (float) Math.max(-12, Math.min(12, a.optDouble(i, 0)));
            applyEq();
            c.resolve();
        });
    }

    /** Even out loudness: { level: 0 off, 1 light, 2 medium, 3 strong } → { supported }. */
    @PluginMethod
    public void setLeveling(PluginCall call) {
        onMain(call, c -> {
            levelStep = Math.max(0, Math.min(3, c.getInt("level", 0)));
            applyEq();
            JSObject o = new JSObject();
            o.put("supported", android.os.Build.VERSION.SDK_INT >= 28);
            c.resolve(o);
        });
    }

    // ------------------------------------------------- lock-screen buttons
    // Extra buttons on the lock screen / notification (and the car), chosen in Settings.
    // A tap comes back through the session (CarLibrary.onCustomCommand) to onLockButton.
    private final java.util.List<String> lockButtons = new java.util.ArrayList<>();
    private String lockSpeed = "Speed", lockSleep = "Sleep timer";

    static androidx.media3.session.SessionCommand lockCommand(String id) {
        return new androidx.media3.session.SessionCommand("inkwell." + id, android.os.Bundle.EMPTY);
    }

    static final String[] LOCK_IDS = { "speed", "sleep", "ask", "bookmark", "nextch", "prevch" };

    private static int lockIcon(String id) {
        switch (id) {
            case "speed": return R.drawable.ic_lock_speed;
            case "sleep": return R.drawable.ic_lock_sleep;
            case "ask": return R.drawable.ic_lock_ask;
            case "bookmark": return R.drawable.ic_lock_bookmark;
            case "nextch": return R.drawable.ic_lock_next_ch;
            default: return R.drawable.ic_lock_prev_ch;
        }
    }

    private String lockLabel(String id) {
        switch (id) {
            case "speed": return lockSpeed;
            case "sleep": return lockSleep;
            case "ask": return "Ask about the book";
            case "bookmark": return "Bookmark";
            case "nextch": return "Next chapter";
            default: return "Previous chapter";
        }
    }

    private void publishLockButtons() {
        if (session == null) return;
        com.google.common.collect.ImmutableList.Builder<androidx.media3.session.CommandButton> b = com.google.common.collect.ImmutableList.builder();
        for (String id : lockButtons) {
            b.add(
                new androidx.media3.session.CommandButton.Builder(androidx.media3.session.CommandButton.ICON_UNDEFINED)
                    .setCustomIconResId(lockIcon(id))
                    .setDisplayName(lockLabel(id))
                    .setSessionCommand(lockCommand(id))
                    .build()
            );
        }
        session.setMediaButtonPreferences(b.build());
    }

    /** Which extra buttons (ids in order, up to 3) and what the speed / sleep ones say now. */
    @PluginMethod
    public void setLockButtons(PluginCall call) {
        onMain(call, c -> {
            com.getcapacitor.JSArray a = c.getArray("buttons", new com.getcapacitor.JSArray());
            lockButtons.clear();
            for (int i = 0; i < a.length() && lockButtons.size() < 3; i++) {
                String id = a.optString(i, "");
                if (java.util.Arrays.asList(LOCK_IDS).contains(id)) lockButtons.add(id);
            }
            lockSpeed = c.getString("speed", "Speed");
            lockSleep = c.getString("sleep", "Sleep timer");
            publishLockButtons();
            c.resolve();
        });
    }

    // ------------------------------------------------------- home-screen player widget (#20)

    /** What the player widget shows (chapter, time left, speed, sleep…), sent by the app when it changes. */
    @PluginMethod
    public void setWidget(PluginCall call) {
        PlayerWidget.save(getContext(), call.getData());
        call.resolve();
    }

    /** The cover of what's loaded now (a file:// or https:// address), or null. Main thread. */
    @androidx.annotation.Nullable
    static String widgetArtwork() {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.player == null || p.player.getMediaItemCount() == 0) return null;
        Uri u = p.player.getMediaMetadata().artworkUri;
        return u == null ? null : u.toString();
    }

    /**
     * A widget button: true when the app's player took it. Skips seek here at once (as the headset's
     * do); play / pause, chapters, speed and sleep go to the app. False: nothing loaded (app closed).
     */
    static boolean widgetDo(String what) {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.player == null || p.player.getMediaItemCount() == 0 || p.getBridge() == null) return false;
        p.main.post(() -> {
            if ("back".equals(what)) p.skipBy(-skipBackS, "previous");
            else if ("fwd".equals(what)) p.skipBy(skipForwardS, "next");
            else {
                wake();
                p.remote(what);
            }
        });
        return true;
    }

    /** A lock-screen button was tapped. Ask opens Driving mode (over the lock screen); the rest go to the app. */
    static void onLockButton(Context ctx, String id) {
        InkwellPlayerPlugin p = instance;
        if ("ask".equals(id)) {
            if (MainActivity.inFront && p != null) {
                p.main.post(() -> p.remote("ask"));
            } else {
                MainActivity.openOverLock(ctx);
            }
            return;
        }
        if (p == null) return;
        wake();
        p.main.post(() -> p.remote(id));
    }

    /** Driving mode opened from the lock screen is done: back to the lock screen. */
    @PluginMethod
    public void lockDone(PluginCall call) {
        main.post(() -> {
            if (getActivity() instanceof MainActivity) ((MainActivity) getActivity()).leaveLock();
            call.resolve();
        });
    }

    /**
     * How loud the current file is between `from` and `to` (seconds), in 20 ms steps (dB, 0 = full
     * scale): the app finds the narrator's pauses in it, so resuming starts at a breath, not mid-word.
     * Reads the file again on its own (the playing copy is untouched); gives up after 4 s.
     */
    @PluginMethod
    public void levels(PluginCall call) {
        onMain(call, c -> {
            MediaItem item = player.getCurrentMediaItem();
            if (item == null || item.localConfiguration == null) {
                c.reject("Nothing playing");
                return;
            }
            final Uri uri = item.localConfiguration.uri;
            final Map<String, String> headers = new HashMap<>(requestHeaders);
            final double from = Math.max(0, c.getDouble("from", 0.0));
            final double to = c.getDouble("to", from + 10);
            new Thread(() -> {
                android.media.MediaExtractor ex = new android.media.MediaExtractor();
                android.media.MediaCodec codec = null;
                try {
                    String scheme = uri.getScheme() == null ? "" : uri.getScheme();
                    if (scheme.startsWith("http")) ex.setDataSource(uri.toString(), headers);
                    else ex.setDataSource(getContext(), uri, null);
                    int track = -1;
                    android.media.MediaFormat fmt = null;
                    for (int i = 0; i < ex.getTrackCount(); i++) {
                        android.media.MediaFormat f = ex.getTrackFormat(i);
                        String mime = f.getString(android.media.MediaFormat.KEY_MIME);
                        if (mime != null && mime.startsWith("audio/")) {
                            track = i;
                            fmt = f;
                            break;
                        }
                    }
                    if (track < 0) throw new Exception("No audio");
                    ex.selectTrack(track);
                    ex.seekTo((long) (from * 1e6), android.media.MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                    codec = android.media.MediaCodec.createDecoderByType(fmt.getString(android.media.MediaFormat.KEY_MIME));
                    codec.configure(fmt, null, null, 0);
                    codec.start();
                    android.media.MediaCodec.BufferInfo info = new android.media.MediaCodec.BufferInfo();
                    int rate = fmt.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE);
                    int channels = fmt.getInteger(android.media.MediaFormat.KEY_CHANNEL_COUNT);
                    boolean floatPcm = false;
                    java.util.ArrayList<Double> out = new java.util.ArrayList<>();
                    double winStart = -1, sum = 0;
                    int n = 0, per = 0;
                    long deadline = System.currentTimeMillis() + 4000;
                    boolean inputDone = false, done = false;
                    while (!done && System.currentTimeMillis() < deadline) {
                        if (!inputDone) {
                            int ib = codec.dequeueInputBuffer(10000);
                            if (ib >= 0) {
                                java.nio.ByteBuffer buf = codec.getInputBuffer(ib);
                                int size = ex.readSampleData(buf, 0);
                                if (size < 0 || ex.getSampleTime() > to * 1e6) {
                                    codec.queueInputBuffer(ib, 0, 0, 0, android.media.MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                                    inputDone = true;
                                } else {
                                    codec.queueInputBuffer(ib, 0, size, ex.getSampleTime(), 0);
                                    ex.advance();
                                }
                            }
                        }
                        int ob = codec.dequeueOutputBuffer(info, 10000);
                        if (ob == android.media.MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
                            android.media.MediaFormat of = codec.getOutputFormat();
                            rate = of.getInteger(android.media.MediaFormat.KEY_SAMPLE_RATE);
                            channels = of.getInteger(android.media.MediaFormat.KEY_CHANNEL_COUNT);
                            floatPcm = of.containsKey(android.media.MediaFormat.KEY_PCM_ENCODING)
                                && of.getInteger(android.media.MediaFormat.KEY_PCM_ENCODING) == android.media.AudioFormat.ENCODING_PCM_FLOAT;
                        } else if (ob >= 0) {
                            if ((info.flags & android.media.MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) done = true;
                            java.nio.ByteBuffer buf = codec.getOutputBuffer(ob);
                            if (buf != null && info.size > 0) {
                                buf.position(info.offset);
                                buf.limit(info.offset + info.size);
                                java.nio.ByteBuffer le = buf.slice().order(java.nio.ByteOrder.nativeOrder());
                                int bytes = floatPcm ? 4 : 2;
                                int frames = info.size / (bytes * channels);
                                per = Math.max(1, rate / 50); // 20 ms
                                double t0 = info.presentationTimeUs / 1e6;
                                for (int f = 0; f < frames; f++) {
                                    double t = t0 + (double) f / rate;
                                    double v = 0;
                                    for (int ch = 0; ch < channels; ch++) {
                                        int at = (f * channels + ch) * bytes;
                                        v += floatPcm ? le.getFloat(at) : le.getShort(at) / 32768.0;
                                    }
                                    v /= channels;
                                    if (t < from) continue;
                                    if (t > to) {
                                        done = true;
                                        break;
                                    }
                                    if (winStart < 0) winStart = t;
                                    sum += v * v;
                                    if (++n == per) {
                                        out.add(10 * Math.log10(sum / n + 1e-12));
                                        sum = 0;
                                        n = 0;
                                    }
                                }
                            }
                            codec.releaseOutputBuffer(ob, false);
                        }
                    }
                    com.getcapacitor.JSArray arr = new com.getcapacitor.JSArray();
                    for (Double d : out) arr.put(Math.round(d * 10) / 10.0);
                    JSObject r = new JSObject();
                    r.put("start", winStart < 0 ? from : winStart);
                    r.put("step", 0.02);
                    r.put("db", arr);
                    c.resolve(r);
                } catch (Exception e) {
                    c.reject(e.getMessage() == null ? "Couldn't read the audio" : e.getMessage());
                } finally {
                    try {
                        if (codec != null) {
                            codec.stop();
                            codec.release();
                        }
                    } catch (Exception ignored) {}
                    ex.release();
                }
            }).start();
        });
    }

    @PluginMethod
    public void setVolume(PluginCall call) {
        onMain(call, c -> {
            player.setVolume(c.getFloat("volume", 1f));
            c.resolve();
        });
    }

    @PluginMethod
    public void stop(PluginCall call) {
        onMain(call, c -> {
            cancelSeek();
            player.stop();
            player.clearMediaItems();
            emitState();
            c.resolve();
        });
    }

    @PluginMethod
    public void getState(PluginCall call) {
        onMain(call, c -> c.resolve(snapshot()));
    }

    // ------------------------------------------------------------ sleep detection
    // While a book plays, watch the accelerometer. If the phone lies perfectly
    // still for the chosen time, the listener has most likely fallen asleep:
    // fade out, pause, and rewind to where the stillness began. Any movement
    // during the fade cancels it.

    private boolean sleepDetect = false;
    private long stillMs = 15 * 60_000L;
    private SensorManager sensors;
    private boolean watching = false;
    private long lastMove = 0;
    private long moveItem = -1;
    private long movePos = 0;
    private float lx, ly, lz;
    private boolean haveLast = false;
    private boolean fading = false;
    private float fadeFrom = 1f;

    private final SensorEventListener motion = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent e) {
            float x = e.values[0], y = e.values[1], z = e.values[2];
            if (haveLast) {
                float d = Math.abs(x - lx) + Math.abs(y - ly) + Math.abs(z - lz);
                // Breathing on a mattress stays well under this; picking the phone up or turning over doesn't.
                if (d > 0.9f) main.post(() -> moved());
            }
            lx = x;
            ly = y;
            lz = z;
            haveLast = true;
        }

        @Override
        public void onAccuracyChanged(Sensor s, int a) {}
    };

    private void moved() {
        lastMove = System.currentTimeMillis();
        if (player != null) {
            moveItem = player.getCurrentMediaItemIndex();
            movePos = player.getCurrentPosition();
        }
        if (fading) {
            fading = false;
            main.removeCallbacks(fadeStep);
            if (player != null) player.setVolume(fadeFrom);
        }
    }

    private final Runnable stillCheck = new Runnable() {
        @Override
        public void run() {
            if (!watching || player == null) return;
            if (!fading && player.isPlaying() && System.currentTimeMillis() - lastMove > stillMs) {
                fading = true;
                fadeFrom = player.getVolume();
                main.post(fadeStep);
            }
            main.postDelayed(this, 15_000);
        }
    };

    private int fadeTicks = 0;
    private final Runnable fadeStep = new Runnable() {
        @Override
        public void run() {
            if (!fading || player == null) return;
            fadeTicks++;
            player.setVolume(Math.max(0f, fadeFrom * (1f - fadeTicks / 20f)));
            if (fadeTicks < 20) {
                main.postDelayed(this, 1000);
                return;
            }
            fadeTicks = 0;
            fading = false;
            player.pause();
            player.setVolume(fadeFrom);
            // Back to where the phone went still (a little earlier, to catch the context).
            if (moveItem == player.getCurrentMediaItemIndex()) player.seekTo(Math.max(0, movePos - 30_000));
            JSObject d = new JSObject();
            d.put("position", player.getCurrentPosition() / 1000.0);
            d.put("minutes", stillMs / 60_000);
            notifyListeners("autosleep", d, true);
        }
    };

    private void updateSleepWatch(boolean playing) {
        boolean want = sleepDetect && playing;
        if (want == watching) return;
        if (sensors == null) sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
        Sensor acc = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        if (want && acc != null) {
            haveLast = false;
            moved();
            sensors.registerListener(motion, acc, SensorManager.SENSOR_DELAY_NORMAL);
            watching = true;
            main.postDelayed(stillCheck, 15_000);
        } else if (!want && watching) {
            sensors.unregisterListener(motion);
            watching = false;
            main.removeCallbacks(stillCheck);
            if (fading) {
                fading = false;
                main.removeCallbacks(fadeStep);
                fadeTicks = 0;
                if (player != null) player.setVolume(fadeFrom);
            }
        }
    }

    /** Turn sleep detection on/off; minutes = how long the phone must lie still. */
    @PluginMethod
    public void setSleepDetect(PluginCall call) {
        onMain(call, c -> {
            sleepDetect = Boolean.TRUE.equals(c.getBoolean("on", false));
            Double m = c.getDouble("minutes", 15.0);
            stillMs = (long) (Math.max(3.0, m == null ? 15.0 : m) * 60_000);
            updateSleepWatch(player.isPlaying());
            c.resolve();
        });
    }

    // ------------------------------------------------------------ shake to restart the sleep timer
    // While the app asks (a sleep timer running, or just ended): a firm shake — two jolts within
    // a second — tells the app, which restarts the timer. Works with the screen off.
    private boolean shakeOn = false;
    private long jolt1 = 0;
    private long lastShake = 0;
    private final SensorEventListener shakeSensor = new SensorEventListener() {
        @Override
        public void onSensorChanged(SensorEvent e) {
            float x = e.values[0], y = e.values[1], z = e.values[2];
            double g = Math.sqrt(x * x + y * y + z * z) / SensorManager.GRAVITY_EARTH;
            if (g < 2.3) return;
            long now = System.currentTimeMillis();
            if (now - lastShake < 3000) return;
            if (jolt1 > 0 && now - jolt1 < 1000 && now - jolt1 > 120) {
                lastShake = now;
                jolt1 = 0;
                main.post(() -> notifyListeners("shake", new JSObject(), true));
            } else jolt1 = now;
        }

        @Override
        public void onAccuracyChanged(Sensor s, int a) {}
    };

    @PluginMethod
    public void setShakeWatch(PluginCall call) {
        onMain(call, c -> {
            boolean want = Boolean.TRUE.equals(c.getBoolean("on", false));
            if (sensors == null) sensors = (SensorManager) getContext().getSystemService(Context.SENSOR_SERVICE);
            Sensor acc = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            if (want && !shakeOn && acc != null) {
                sensors.registerListener(shakeSensor, acc, SensorManager.SENSOR_DELAY_GAME);
                shakeOn = true;
            } else if (!want && shakeOn) {
                sensors.unregisterListener(shakeSensor);
                shakeOn = false;
            }
            c.resolve();
        });
    }

    /** The quote widget: { quotes: [{ t, title, author, uid, id, c, cover, s }], opts: { alpha, size, every, buttons } }. */
    @PluginMethod
    public void setQuotes(PluginCall call) {
        com.getcapacitor.JSArray a = call.getArray("quotes", new com.getcapacitor.JSArray());
        JSObject opts = call.getObject("opts", null);
        QuoteWidget.save(getContext(), a.toString(), opts == null ? null : opts.toString());
        call.resolve();
    }

    /** The app's own network traffic so far, as Android counts it: { rx, tx } in bytes (problem report). */
    @PluginMethod
    public void traffic(PluginCall call) {
        int uid = android.os.Process.myUid();
        JSObject o = new JSObject();
        o.put("rx", android.net.TrafficStats.getUidRxBytes(uid));
        o.put("tx", android.net.TrafficStats.getUidTxBytes(uid));
        call.resolve(o);
    }

    private static final String[] ICONS = { "classic", "light", "sunset" };

    private static android.content.ComponentName iconAlias(android.content.Context c, String name) {
        String cls = MainActivity.class.getPackage().getName() + ".Icon" + Character.toUpperCase(name.charAt(0)) + name.substring(1);
        return new android.content.ComponentName(c.getPackageName(), cls);
    }

    /** The app icon in use (Settings → Appearance → App icon): { icon, icons }. */
    @PluginMethod
    public void getAppIcon(PluginCall call) {
        android.content.pm.PackageManager pm = getContext().getPackageManager();
        String on = ICONS[0];
        for (String n : ICONS) {
            int st = pm.getComponentEnabledSetting(iconAlias(getContext(), n));
            boolean enabled = st == android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED || (st == android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && n.equals(ICONS[0]));
            if (enabled) on = n;
        }
        JSObject r = new JSObject();
        r.put("icon", on);
        call.resolve(r);
    }

    /** Switch the launcher icon: ic_launcher_sunset. The new one is turned on before the old one goes, so there's always one. */
    @PluginMethod
    public void setAppIcon(PluginCall call) {
        String want = call.getString("icon", ICONS[0]);
        if (!java.util.Arrays.asList(ICONS).contains(want)) {
            call.reject("Unknown icon");
            return;
        }
        android.content.pm.PackageManager pm = getContext().getPackageManager();
        try {
            pm.setComponentEnabledSetting(iconAlias(getContext(), want), android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED, android.content.pm.PackageManager.DONT_KILL_APP);
            for (String n : ICONS)
                if (!n.equals(want)) pm.setComponentEnabledSetting(iconAlias(getContext(), n), android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED, android.content.pm.PackageManager.DONT_KILL_APP);
            call.resolve();
        } catch (Exception e) {
            call.reject(String.valueOf(e.getMessage()));
        }
    }

    /** The library widget's books: { books: [{ uid, title, cover }] } (lib/shelfwidget.js). */
    @PluginMethod
    public void setShelf(PluginCall call) {
        com.getcapacitor.JSArray a = call.getArray("books", new com.getcapacitor.JSArray());
        ShelfWidget.save(getContext(), a.toString());
        call.resolve();
    }

    /** A short tap you can feel (Settings → Appearance): { ms, amplitude 1–255 }. */
    @PluginMethod
    public void haptic(PluginCall call) {
        int ms = Math.max(1, Math.min(60, call.getInt("ms", 12)));
        int amp = Math.max(1, Math.min(255, call.getInt("amplitude", 90)));
        try {
            android.os.Vibrator v;
            if (android.os.Build.VERSION.SDK_INT >= 31) {
                android.os.VibratorManager vm = (android.os.VibratorManager) getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                v = vm == null ? null : vm.getDefaultVibrator();
            } else {
                v = (android.os.Vibrator) getContext().getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (v != null && v.hasVibrator()) {
                if (android.os.Build.VERSION.SDK_INT >= 26) {
                    v.vibrate(android.os.VibrationEffect.createOneShot(ms, v.hasAmplitudeControl() ? amp : android.os.VibrationEffect.DEFAULT_AMPLITUDE));
                } else {
                    v.vibrate(ms);
                }
            }
        } catch (Exception ignored) {
        }
        call.resolve();
    }

    @Override
    public void load() {
        super.load();
        instance = this;
        // A voice request that came while the app was starting.
        if (pendingVoice != null) {
            String q = pendingVoice;
            pendingVoice = null;
            voicePlay(getContext(), q);
        }
    }

    private static String pendingVoice;
    // The app's book in the player (its id, from load): a car pick of the same book just plays.
    static volatile String currentBookId = null;

    /** The app is running (its screen was opened and not closed). */
    static boolean isRunning() {
        InkwellPlayerPlugin p = instance;
        return p != null && p.getBridge() != null;
    }

    /**
     * "Play … on AudioYam": a book of yours that matches plays (Continue listening, Recently
     * played, Downloaded); otherwise the app looks wider (your Library, then a search).
     */
    static void voicePlay(Context context, String query) {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) {
            pendingVoice = query;
            return;
        }
        org.json.JSONObject book = CarCatalog.search(context, query);
        CarCatalog.log(context, "voice: “" + query + "” → " + (book != null ? "“" + book.optString("title") + "”" : "not in your lists, looking wider"));
        JSObject o = new JSObject();
        o.put("query", query);
        if (book != null) o.put("id", book.optString("id"));
        wake();
        p.main.post(() -> p.notifyListeners("voicePlay", o, true));
    }

    /**
     * Android Auto picked a book: the app prepares it (as when you tap Play). False when the
     * app isn't running — then the car plays downloaded books by itself.
     */
    static boolean carPlay(String id, @androidx.annotation.Nullable org.json.JSONObject book) {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) return false;
        JSObject o = new JSObject();
        o.put("id", id);
        // A book found by a search in the car (not in the app's lists): what it is.
        if (book != null) o.put("book", book.toString());
        // Did the app answer? (Asleep in the background, it doesn't — the log says so.)
        final long asked = System.currentTimeMillis();
        carAsked = asked;
        wake(); // its page woken first, in case Android paused it
        p.main.post(() -> p.notifyListeners("carPlay", o, true));
        p.main.postDelayed(() -> {
            if (carAsked == asked) CarCatalog.log(p.getContext(), "the app didn't answer within 5 s (asleep in the background?)");
        }, 5000);
        return true;
    }

    private static volatile long carAsked = 0;

    // ---- search in the car: the app searches your sources (a few seconds), the car shows them ----
    private static final java.util.Map<String, com.google.common.util.concurrent.SettableFuture<String>> searches = new java.util.concurrent.ConcurrentHashMap<>();

    /** Ask the app to search (not on the main thread): its results, or none after `timeoutMs`. */
    static java.util.List<org.json.JSONObject> carSearch(String query, long timeoutMs) {
        java.util.List<org.json.JSONObject> out = new java.util.ArrayList<>();
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) return out;
        String token = Long.toString(System.nanoTime());
        com.google.common.util.concurrent.SettableFuture<String> f = com.google.common.util.concurrent.SettableFuture.create();
        searches.put(token, f);
        JSObject o = new JSObject();
        o.put("query", query);
        o.put("token", token);
        wake();
        p.main.post(() -> p.notifyListeners("carSearch", o, true));
        try {
            org.json.JSONArray a = new org.json.JSONArray(f.get(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS));
            for (int i = 0; i < a.length(); i++) if (a.optJSONObject(i) != null) out.add(a.optJSONObject(i));
        } catch (Exception e) {
            CarCatalog.log(p.getContext(), "the app's search didn't answer in time (" + query + ")");
        } finally {
            searches.remove(token);
        }
        return out;
    }

    /** The app's search results for the car: { token, json }. */
    @PluginMethod
    public void carSearchResults(PluginCall call) {
        com.google.common.util.concurrent.SettableFuture<String> f = searches.get(call.getString("token", ""));
        if (f != null) f.set(call.getString("json", "[]"));
        call.resolve();
    }

    /** The server's addresses and your sign-in, for the car (search and play with the app closed). */
    @PluginMethod
    public void setCarAbs(PluginCall call) {
        CarAbs.save(getContext(), call.getString("json", ""));
        call.resolve();
    }

    /** A sign-in the car renewed while the app was closed: { json } (the app takes the newer one). */
    @PluginMethod
    public void takeCarAbs(PluginCall call) {
        org.json.JSONObject c = CarAbs.cfg(getContext());
        JSObject o = new JSObject();
        o.put("json", c == null ? "" : c.toString());
        call.resolve(o);
    }

    /** The car's request to your server was refused (sign-in ran out): the app renews it. */
    static void askAbsRenew() {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) return;
        p.main.post(() -> p.notifyListeners("carAbsRenew", new JSObject(), true));
    }

    /** The app got the car's pick (first thing it does): for the log. */
    @PluginMethod
    public void carAck(PluginCall call) {
        long asked = carAsked;
        carAsked = 0;
        if (asked > 0) CarCatalog.log(getContext(), "the app answered in " + (System.currentTimeMillis() - asked) + " ms");
        call.resolve();
    }

    /** The car connected and the app is running: give it the app's player (made now if needed). */
    static boolean ensureForCar() {
        InkwellPlayerPlugin p = instance;
        if (p == null || p.getBridge() == null) return false;
        p.ensurePlayer();
        return p.session != null;
    }

    /** The app started the book the car asked for (however it got there): play it in the car. */
    @PluginMethod
    public void carReady(PluginCall call) {
        onMain(call, c -> {
            // Said by the app itself after starting the car's pick (maybe another copy of it): always that.
            if (player != null) CarLibrary.loaded(player, null);
            c.resolve();
        });
    }

    /** What the car asked for and what happened, for Report a problem: { json } (then cleared). */
    @PluginMethod
    public void takeCarLog(PluginCall call) {
        JSObject o = new JSObject();
        o.put("json", CarCatalog.takeLog(getContext()));
        call.resolve(o);
    }

    /** The books Android Auto lists (Continue listening, Recently played, Downloaded). */
    @PluginMethod
    public void setCarCatalog(PluginCall call) {
        CarCatalog.save(getContext(), call.getString("json", "{}"));
        call.resolve();
    }

    /** Where books got to when played from the car with the app closed: { json }. */
    @PluginMethod
    public void takeCarProgress(PluginCall call) {
        JSObject o = new JSObject();
        o.put("json", CarCatalog.takeProgress(getContext()));
        call.resolve(o);
    }

    @Override
    protected void handleOnDestroy() {
        if (instance == this) instance = null;
        main.removeCallbacks(tick);
        if (watching && sensors != null) sensors.unregisterListener(motion);
        main.removeCallbacks(stillCheck);
        main.removeCallbacks(fadeStep);
        if (session != null) {
            session.release();
            session = null;
            PlaybackService.session = null;
        }
        if (player != null) {
            player.release();
            player = null;
        }
        getContext().stopService(new Intent(getContext(), PlaybackService.class));
        // Swiped away: playback stops with the app, so the widget shows it paused.
        PlayerWidget.setPlaying(getContext(), false);
    }

    // ---------------------------------------------------------------- sleep timer note

    private static final int SLEEP_NOTE = 7312;

    /**
     * The sleep timer paused the book: a quiet note saying so, and that Play brings it back with the same
     * timer (owner, 31 Dec, after AudioBooth). { on, title, text } — on false takes it away.
     */
    @PluginMethod
    public void sleepNote(PluginCall call) {
        Context ctx = getContext();
        android.app.NotificationManager nm = (android.app.NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) {
            call.resolve();
            return;
        }
        if (!Boolean.TRUE.equals(call.getBoolean("on", true))) {
            nm.cancel(SLEEP_NOTE);
            call.resolve();
            return;
        }
        if (android.os.Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("sleep") == null) {
            android.app.NotificationChannel ch = new android.app.NotificationChannel("sleep", "Sleep timer", android.app.NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null, null);
            nm.createNotificationChannel(ch);
        }
        android.content.Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        android.app.PendingIntent pi = open == null ? null : android.app.PendingIntent.getActivity(ctx, SLEEP_NOTE, open, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
        androidx.core.app.NotificationCompat.Builder b = new androidx.core.app.NotificationCompat.Builder(ctx, "sleep")
            .setSmallIcon(R.drawable.ic_lock_sleep)
            .setContentTitle(call.getString("title", "Sleep timer ended"))
            .setContentText(call.getString("text", ""))
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_LOW)
            .setAutoCancel(true)
            .setTimeoutAfter(30 * 60 * 1000L)
            .setContentIntent(pi);
        try {
            nm.notify(SLEEP_NOTE, b.build());
        } catch (SecurityException ignored) {}
        call.resolve();
    }
}
