package app.inkwell.books;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import androidx.annotation.Nullable;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.ForwardingPlayer;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DataSource;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.datasource.ResolvingDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import org.json.JSONObject;
import androidx.media3.session.MediaLibraryService;
import androidx.media3.session.MediaSession;

/**
 * Keeps audiobook playback alive in the background and owns the media
 * notification / lock-screen controls. The player and session are created by
 * {@link InkwellPlayerPlugin}; this service only publishes the session.
 *
 * A library service, so Android Auto can show the app ({@link CarLibrary}). When the car opens
 * it with the app closed (no player yet), the service makes a small one of its own for
 * downloaded books; it steps aside as soon as the app starts its player.
 */
@OptIn(markerClass = UnstableApi.class)
public class PlaybackService extends MediaLibraryService {

    @Nullable
    static MediaLibrarySession session;
    @Nullable
    private static PlaybackService running;
    // The car-only player (the app closed), and its session.
    @Nullable
    private static ExoPlayer ownPlayer;
    @Nullable
    private static MediaLibrarySession ownSession;
    private final Handler main = new Handler(Looper.getMainLooper());
    // Headers a book's saved stream links need (e.g. a server's sign-in), for the car-only player.
    @Nullable
    static JSONObject carHeaders;

    // While a downloaded book plays from the car without the app: note where it is, for the app.
    private final Runnable keepPlace = new Runnable() {
        @Override
        public void run() {
            savePlace();
            if (ownPlayer != null && ownPlayer.isPlaying()) main.postDelayed(this, 15000);
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        running = this;
        if (session != null) {
            addSession(session);
        }
    }

    // When a car (or another outside controller) last connected: while it's recent, the app's
    // page is kept awake with the screen off, so picks and searches in the car are answered.
    static volatile long carSeenAt = 0;

    @Nullable
    @Override
    public MediaLibrarySession onGetSession(MediaSession.ControllerInfo controllerInfo) {
        if (!getPackageName().equals(controllerInfo.getPackageName()) && controllerInfo.getPackageName().contains("gearhead")) {
            carSeenAt = System.currentTimeMillis();
            InkwellPlayerPlugin.wake();
        }
        // The app is running: its own player serves the car. Else (app closed) a car-only one.
        if (session == null && !InkwellPlayerPlugin.ensureForCar()) {
            makeOwn();
            CarCatalog.log(this, controllerInfo.getPackageName() + " connected — app closed, car-only player");
        } else if (session != null && session != ownSession && !getPackageName().equals(controllerInfo.getPackageName())) {
            CarCatalog.log(this, controllerInfo.getPackageName() + " connected — using the app's player");
        }
        return session;
    }

    private void makeOwn() {
        DataSource.Factory upstream = new DefaultDataSource.Factory(this, new DefaultHttpDataSource.Factory().setAllowCrossProtocolRedirects(true).setUserAgent("Inkwell/1.2 (Android) ExoPlayer"));
        DataSource.Factory withHeaders = new ResolvingDataSource.Factory(upstream, spec -> {
            JSONObject h = carHeaders;
            if (h == null || h.length() == 0) return spec;
            Map<String, String> m = new HashMap<>();
            for (Iterator<String> k = h.keys(); k.hasNext(); ) {
                String n = k.next();
                m.put(n, h.optString(n));
            }
            return spec.withAdditionalHeaders(m);
        });
        ownPlayer = new ExoPlayer.Builder(this)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(withHeaders))
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_SPEECH).build(), true)
            .setHandleAudioBecomingNoisy(true)
            .build();
        ownPlayer.addListener(new Player.Listener() {
            @Override
            public void onIsPlayingChanged(boolean isPlaying) {
                savePlace();
                if (isPlaying) main.postDelayed(keepPlace, 15000);
            }

            // The end of the book or episode: finished, so the car's Play doesn't come back to it.
            @Override
            public void onPlaybackStateChanged(int state) {
                if (state != Player.STATE_ENDED || CarLibrary.carBook == null) return;
                CarCatalog.finish(PlaybackService.this, CarLibrary.carBook);
                CarCatalog.log(PlaybackService.this, "finished in the car with the app closed");
            }

            @Override
            public void onPlayerError(@androidx.annotation.NonNull androidx.media3.common.PlaybackException error) {
                CarCatalog.log(PlaybackService.this, "couldn't play (" + error.getErrorCodeName() + ") — saved links may have expired: open the app once");
            }
        });
        ownSession = new MediaLibrarySession.Builder(this, withSkips(ownPlayer), new CarLibrary(this))
            .setPeriodicPositionUpdateEnabled(false) // see InkwellPlayerPlugin: Bluetooth crash (#18)
            .setBitmapLoader(InkwellPlayerPlugin.smallCovers(this))
            .build();
        session = ownSession;
    }

    /**
     * The car's next / previous become skip forward / back by your skip lengths (Settings), as with
     * the app open: a podcast episode is one part, so "next part" did nothing (#21).
     */
    private Player withSkips(ExoPlayer p) {
        SharedPreferences sp = getSharedPreferences("carSkips", Context.MODE_PRIVATE);
        return new ForwardingPlayer(p) {
            @Override
            public Player.Commands getAvailableCommands() {
                return super.getAvailableCommands().buildUpon()
                    .add(Player.COMMAND_SEEK_TO_NEXT).add(Player.COMMAND_SEEK_TO_PREVIOUS)
                    .add(Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM).add(Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM)
                    .build();
            }

            @Override
            public boolean isCommandAvailable(int command) {
                return command == Player.COMMAND_SEEK_TO_NEXT || command == Player.COMMAND_SEEK_TO_PREVIOUS ||
                    command == Player.COMMAND_SEEK_TO_NEXT_MEDIA_ITEM || command == Player.COMMAND_SEEK_TO_PREVIOUS_MEDIA_ITEM ||
                    super.isCommandAvailable(command);
            }

            @Override
            public void seekToNext() {
                skip(sp.getFloat("forward", 30f));
            }

            @Override
            public void seekToNextMediaItem() {
                skip(sp.getFloat("forward", 30f));
            }

            @Override
            public void seekToPrevious() {
                skip(-sp.getFloat("back", 15f));
            }

            @Override
            public void seekToPreviousMediaItem() {
                skip(-sp.getFloat("back", 15f));
            }

            private void skip(float seconds) {
                if (p.getMediaItemCount() == 0) return;
                long to = p.getCurrentPosition() + (long) (seconds * 1000);
                long dur = p.getDuration();
                int i = p.getCurrentMediaItemIndex();
                if (dur != C.TIME_UNSET && to >= dur) {
                    // Past this part's end: the start of the next part, else just before the end.
                    if (i + 1 < p.getMediaItemCount()) p.seekTo(i + 1, 0);
                    else p.seekTo(i, Math.max(0, dur - 1000));
                } else {
                    p.seekTo(i, Math.max(0, to));
                }
            }
        };
    }

    private static void savePlace() {
        ExoPlayer p = ownPlayer;
        PlaybackService s = running;
        if (p == null || s == null || CarLibrary.carBook == null || p.getMediaItemCount() == 0) return;
        if (p.getPlaybackState() == Player.STATE_ENDED) return; // finished: CarCatalog.finish has it
        int track = p.getCurrentMediaItemIndex() + CarLibrary.carTrackOffset;
        double time = p.getCurrentPosition() / 1000.0;
        CarCatalog.saveProgress(s, CarLibrary.carBook, track, time);
        CarCatalog.touch(s, CarLibrary.carBook, track, time);
        // From your Audiobookshelf: your place goes back to the server too (Absorb, the web player).
        double[] starts = CarLibrary.absStarts;
        if (CarLibrary.carBook.startsWith("abs:") && starts != null && p.getCurrentMediaItemIndex() < starts.length) {
            CarAbs.savePlace(s, CarLibrary.carBook.substring(4), starts[p.getCurrentMediaItemIndex()] + time, CarLibrary.absTotal);
        }
    }

    /** The app started its own player: the car-only one stops and lets go. */
    static void useAppSession(MediaLibrarySession appSession) {
        PlaybackService s = running;
        if (ownSession != null) {
            savePlace();
            if (s != null) s.removeSession(ownSession);
            ownSession.release();
            ownSession = null;
        }
        if (ownPlayer != null) {
            ownPlayer.release();
            ownPlayer = null;
        }
        CarLibrary.carBook = null;
        session = appSession;
        if (s != null && appSession != null) s.addSession(appSession);
    }

    @Override
    public void onDestroy() {
        savePlace();
        if (ownSession != null) {
            if (session == ownSession) session = null;
            ownSession.release();
            ownSession = null;
        }
        if (ownPlayer != null) {
            ownPlayer.release();
            ownPlayer = null;
        }
        running = null;
        super.onDestroy();
    }

    @Override
    public void onTaskRemoved(@Nullable Intent rootIntent) {
        MediaSession s = session;
        if (s == null) {
            stopSelf();
            return;
        }
        Player p = s.getPlayer();
        if (!p.getPlayWhenReady() || p.getMediaItemCount() == 0 || p.getPlaybackState() == Player.STATE_ENDED) {
            stopSelf();
        }
    }
}
