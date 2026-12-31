package app.inkwell.books;

import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.OptIn;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultDataSource;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.ui.AspectRatioFrameLayout;
import androidx.media3.ui.PlayerView;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;

/**
 * A film or series episode, full screen and sideways (owner, 31 Dec: "plays inside our app").
 * Media3 plays nearly any file a debrid service gives (MKV, HEVC, surround sound); the controls
 * have ±10 s, the seek bar, subtitles and the audio track. Back closes it and reports the place.
 */
@OptIn(markerClass = UnstableApi.class)
public class VideoActivity extends AppCompatActivity {

    private ExoPlayer player;
    private String id = "";
    private String error = null;
    private boolean reported = false;

    @Override
    @SuppressWarnings("unchecked")
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.hide(WindowInsetsCompat.Type.systemBars());
        bars.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);

        String url = getIntent().getStringExtra("url");
        String title = getIntent().getStringExtra("title");
        String sub = getIntent().getStringExtra("sub");
        String gotId = getIntent().getStringExtra("id");
        id = gotId == null ? "" : gotId;
        double start = getIntent().getDoubleExtra("start", 0);
        HashMap<String, String> headers = new HashMap<>();
        Object h = getIntent().getSerializableExtra("headers");
        if (h instanceof HashMap) headers = (HashMap<String, String>) h;

        DefaultHttpDataSource.Factory http = new DefaultHttpDataSource.Factory()
            .setAllowCrossProtocolRedirects(true)
            .setUserAgent("AudioYam/1.0 (Android) ExoPlayer")
            .setConnectTimeoutMs(20000)
            .setReadTimeoutMs(30000)
            .setDefaultRequestProperties(headers);
        DefaultDataSource.Factory data = new DefaultDataSource.Factory(this, http);
        // No sound on some films (owner, 31 Dec): their audio is AC3 / E-AC3 / DTS / TrueHD, which the phone's own decoders
        // often lack. The FFmpeg decoder plays those when the phone can't; a broken hardware decoder falls back too.
        DefaultRenderersFactory renderers = new DefaultRenderersFactory(this)
            .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_ON)
            .setEnableDecoderFallback(true);
        player = new ExoPlayer.Builder(this, renderers)
            .setMediaSourceFactory(new DefaultMediaSourceFactory(data))
            .setSeekBackIncrementMs(10000)
            .setSeekForwardIncrementMs(10000)
            .build();
        // Takes the sound from the audiobook player (it pauses), as any video app would.
        player.setAudioAttributes(new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA).setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build(), true);

        List<MediaItem.SubtitleConfiguration> subs = new ArrayList<>();
        ArrayList<String> subUrls = getIntent().getStringArrayListExtra("subUrls");
        ArrayList<String> subLangs = getIntent().getStringArrayListExtra("subLangs");
        ArrayList<String> subLabels = getIntent().getStringArrayListExtra("subLabels");
        if (subUrls != null) {
            for (int i = 0; i < subUrls.size(); i++) {
                String su = subUrls.get(i);
                String mime = su.toLowerCase().contains(".vtt") ? MimeTypes.TEXT_VTT : MimeTypes.APPLICATION_SUBRIP;
                MediaItem.SubtitleConfiguration.Builder b = new MediaItem.SubtitleConfiguration.Builder(Uri.parse(su)).setMimeType(mime);
                if (subLangs != null && i < subLangs.size() && !subLangs.get(i).isEmpty()) b.setLanguage(subLangs.get(i));
                if (subLabels != null && i < subLabels.size()) b.setLabel(subLabels.get(i));
                subs.add(b.build());
            }
        }
        MediaItem item = new MediaItem.Builder().setUri(Uri.parse(url == null ? "" : url)).setSubtitleConfigurations(subs).build();

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);
        PlayerView view = new PlayerView(this);
        view.setPlayer(player);
        view.setShowNextButton(false);
        view.setShowPreviousButton(false);
        view.setShowSubtitleButton(true);
        view.setShowRewindButton(true);
        view.setShowFastForwardButton(true);
        view.setKeepScreenOn(true);
        root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Top bar while the controls show: back, the film's name, and the screen fit (Fit / Zoom / Stretch).
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.HORIZONTAL);
        head.setGravity(Gravity.CENTER_VERTICAL);
        head.setPadding(dp(16), dp(10), dp(20), dp(10));
        head.setBackgroundColor(0x66000000);
        TextView back = pill("\u2190");
        back.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        back.setBackgroundColor(Color.TRANSPARENT);
        back.setContentDescription("Back");
        back.setOnClickListener(x -> finish());
        head.addView(back);
        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        names.setPadding(dp(8), 0, dp(8), 0);
        TextView t = new TextView(this);
        t.setText(title == null ? "" : title);
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        t.setSingleLine(true);
        t.setTypeface(android.graphics.Typeface.SERIF, android.graphics.Typeface.BOLD);
        names.addView(t);
        if (sub != null && !sub.isEmpty()) {
            TextView s = new TextView(this);
            s.setText(sub);
            s.setTextColor(0xCCFFFFFF);
            s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            s.setSingleLine(true);
            names.addView(s);
        }
        head.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        // Screen fit (owner, 31 Dec): Fit (whole picture), Zoom (fills the screen, edges cut), Stretch. Remembered.
        android.content.SharedPreferences prefs = getSharedPreferences("video", MODE_PRIVATE);
        final int[] fit = { prefs.getInt("fit", 0) };
        TextView fitBtn = pill(FITS[fit[0]]);
        view.setResizeMode(MODES[fit[0]]);
        fitBtn.setOnClickListener(x -> {
            fit[0] = (fit[0] + 1) % MODES.length;
            view.setResizeMode(MODES[fit[0]]);
            fitBtn.setText(FITS[fit[0]]);
            prefs.edit().putInt("fit", fit[0]).apply();
            flash(FITS[fit[0]]);
        });
        head.addView(fitBtn);
        root.addView(head, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility -> head.setVisibility(visibility));

        // "−10 s" / "+10 s" in the middle for a moment after a double tap.
        hint = new TextView(this);
        hint.setTextColor(Color.WHITE);
        hint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        hint.setPadding(dp(18), dp(10), dp(18), dp(10));
        hint.setBackgroundColor(0x99000000);
        hint.setVisibility(View.GONE);
        root.addView(hint, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        // Double tap on the left / right of the picture: back / forward 10 s (single taps still show the controls).
        android.view.GestureDetector taps = new android.view.GestureDetector(this, new android.view.GestureDetector.SimpleOnGestureListener() {
            @Override
            public boolean onDoubleTap(android.view.MotionEvent e) {
                float x = e.getX(), w = view.getWidth();
                if (x < w * 0.4f) {
                    player.seekTo(Math.max(0, player.getCurrentPosition() - 10000));
                    flash("\u2212 10 s");
                } else if (x > w * 0.6f) {
                    long d = player.getDuration();
                    long to = player.getCurrentPosition() + 10000;
                    player.seekTo(d == C.TIME_UNSET ? to : Math.min(d, to));
                    flash("+ 10 s");
                } else {
                    player.setPlayWhenReady(!player.getPlayWhenReady());
                }
                return true;
            }
        });
        view.setOnTouchListener((v, e) -> {
            taps.onTouchEvent(e);
            return false;
        });
        setContentView(root);

        player.addListener(new Player.Listener() {
            @Override
            public void onPlayerError(PlaybackException e) {
                error = e.getErrorCodeName();
                Toast.makeText(VideoActivity.this, "Can't play this copy (" + error + ") — try another", Toast.LENGTH_LONG).show();
            }
        });
        player.setMediaItem(item, (long) (Math.max(0, start) * 1000));
        player.prepare();
        player.setPlayWhenReady(true);
    }

    private static final int[] MODES = { AspectRatioFrameLayout.RESIZE_MODE_FIT, AspectRatioFrameLayout.RESIZE_MODE_ZOOM, AspectRatioFrameLayout.RESIZE_MODE_FILL };
    private static final String[] FITS = { "Fit", "Zoom", "Stretch" };
    private TextView hint;
    private final Runnable hideHint = () -> {
        if (hint != null) hint.setVisibility(View.GONE);
    };

    private void flash(String text) {
        hint.setText(text);
        hint.setVisibility(View.VISIBLE);
        hint.removeCallbacks(hideHint);
        hint.postDelayed(hideHint, 700);
    }

    private TextView pill(String text) {
        TextView b = new TextView(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        b.setPadding(dp(14), dp(8), dp(14), dp(8));
        b.setBackgroundColor(0x33FFFFFF);
        b.setClickable(true);
        b.setFocusable(true);
        return b;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private void report() {
        if (reported || player == null) return;
        reported = true;
        long d = player.getDuration();
        InkwellVideoPlugin.closed(id, player.getCurrentPosition() / 1000.0, d == C.TIME_UNSET ? 0 : d / 1000.0, error);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (player != null) player.pause();
        if (isFinishing()) report();
    }

    @Override
    protected void onDestroy() {
        report();
        if (player != null) player.release();
        player = null;
        super.onDestroy();
    }
}
