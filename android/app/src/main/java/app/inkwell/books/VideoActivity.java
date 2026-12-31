package app.inkwell.books;

import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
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
        view.setKeepScreenOn(true);
        root.addView(view, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // The film's name at the top while the controls show.
        LinearLayout head = new LinearLayout(this);
        head.setOrientation(LinearLayout.VERTICAL);
        int pad = dp(20);
        head.setPadding(pad + dp(16), dp(14), pad, dp(10));
        TextView t = new TextView(this);
        t.setText(title == null ? "" : title);
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 17);
        t.setTypeface(android.graphics.Typeface.SERIF, android.graphics.Typeface.BOLD);
        head.addView(t);
        if (sub != null && !sub.isEmpty()) {
            TextView s = new TextView(this);
            s.setText(sub);
            s.setTextColor(0xCCFFFFFF);
            s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 12);
            head.addView(s);
        }
        head.setBackgroundColor(0x66000000);
        root.addView(head, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));
        view.setControllerVisibilityListener((PlayerView.ControllerVisibilityListener) visibility -> head.setVisibility(visibility));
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
