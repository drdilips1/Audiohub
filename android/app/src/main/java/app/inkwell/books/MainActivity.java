package app.inkwell.books;

import android.content.Intent;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(InkwellPlayerPlugin.class);
        registerPlugin(InkwellTtsPlugin.class);
        registerPlugin(InkwellVoicesPlugin.class);
        registerPlugin(InkwellDownloadsPlugin.class);
        registerPlugin(InkwellTranscribePlugin.class);
        registerPlugin(InkwellWebPlugin.class);
        registerPlugin(OceanPDFPlugin.class);
        registerPlugin(InkwellUpdatePlugin.class);
        registerPlugin(InkwellReadAloudPlugin.class);
        registerPlugin(InkwellListenPlugin.class);
        registerPlugin(InkwellLocalPlugin.class);
        registerPlugin(InkwellSmbPlugin.class);
        super.onCreate(savedInstanceState);
        keepAwakeInBackground();
        voice(getIntent());
        overLock(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        voice(intent);
        overLock(intent);
    }

    /**
     * The app's screen is a web page in its own process, which Android lowers (and can freeze)
     * once it isn't visible. The car (or a voice request) then asks a sleeping app to prepare a
     * book, and nothing happens until the app is opened. Keep that process as important as the
     * app itself — which, while playing or connected to the car, Android keeps running.
     */
    private void keepAwakeInBackground() {
        try {
            if (android.os.Build.VERSION.SDK_INT >= 26 && getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().setRendererPriorityPolicy(android.webkit.WebView.RENDERER_PRIORITY_IMPORTANT, false);
            }
        } catch (Exception ignored) {}
    }

    /**
     * The screen went off (or another app came up) while a book plays or the car is connected:
     * Android hides the app's page and slows it to a crawl, so after a minute or so the car's
     * picks, searches and the app's own steps (the next part, your place) stop being answered.
     * Tell the page, so it can pause expensive work while it isn't visible.
     */
    @Override
    public void onStart() {
        super.onStart();
        away(false);
    }

    @Override
    public void onStop() {
        super.onStop();
        away(true);
        android.os.Handler h = new android.os.Handler(android.os.Looper.getMainLooper());
        Runnable keep = () -> {
            if (InkwellPlayerPlugin.wantsAwake()) InkwellPlayerPlugin.wake();
        };
        h.postDelayed(keep, 400);
        h.postDelayed(keep, 2000);
    }

    private void away(boolean gone) {
        InkwellPlayerPlugin.away = gone;
        try {
            if (getBridge() != null && getBridge().getWebView() != null)
                getBridge().getWebView().evaluateJavascript(gone ? "document.documentElement.dataset.away='1'" : "delete document.documentElement.dataset.away", null);
        } catch (Exception ignored) {}
    }

    @Override
    public boolean dispatchKeyEvent(android.view.KeyEvent event) {
        if (InkwellWebPlugin.wantsVolumeKeys() && (event.getKeyCode() == android.view.KeyEvent.KEYCODE_VOLUME_UP || event.getKeyCode() == android.view.KeyEvent.KEYCODE_VOLUME_DOWN)) {
            if (event.getAction() == android.view.KeyEvent.ACTION_DOWN) InkwellWebPlugin.volumeKey(event.getKeyCode() == android.view.KeyEvent.KEYCODE_VOLUME_DOWN ? "next" : "previous");
            return true;
        }
        return super.dispatchKeyEvent(event);
    }

    /** "Play … on AudioYam" from Google Assistant: hand the words to the player. */
    private void voice(Intent intent) {
        if (intent == null || !"android.media.action.MEDIA_PLAY_FROM_SEARCH".equals(intent.getAction())) return;
        String q = intent.getStringExtra(android.app.SearchManager.QUERY);
        InkwellPlayerPlugin.voicePlay(this, q == null ? "" : q);
        intent.setAction(Intent.ACTION_MAIN);
    }

    // ------------------------------------------- Ask from the lock screen
    // The lock screen Ask button opens Driving mode on top of the lock screen.
    static volatile boolean inFront = false;
    static final String ASK_URL = "app.inkwell.books://ask?lock=1";
    private static final int ASK_NOTE = 7311;
    private boolean shownOverLock = false;

    @Override
    public void onResume() {
        super.onResume();
        inFront = true;
    }

    @Override
    public void onPause() {
        super.onPause();
        inFront = false;
    }

    static void openOverLock(android.content.Context ctx) {
        android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(ASK_URL), ctx, MainActivity.class);
        i.addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK | android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP);
        i.putExtra("overLock", true);
        android.app.PendingIntent pi = android.app.PendingIntent.getActivity(ctx, ASK_NOTE, i, android.app.PendingIntent.FLAG_IMMUTABLE | android.app.PendingIntent.FLAG_UPDATE_CURRENT);
        android.app.NotificationManager nm = (android.app.NotificationManager) ctx.getSystemService(android.content.Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (android.os.Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel("ask") == null) {
            android.app.NotificationChannel ch = new android.app.NotificationChannel("ask", "Ask from the lock screen", android.app.NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null);
            ch.setLockscreenVisibility(android.app.Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        }
        androidx.core.app.NotificationCompat.Builder b = new androidx.core.app.NotificationCompat.Builder(ctx, "ask")
            .setSmallIcon(R.drawable.ic_lock_ask)
            .setContentTitle("Ask about the book")
            .setContentText("Tap to ask in Driving mode")
            .setPriority(androidx.core.app.NotificationCompat.PRIORITY_HIGH)
            .setCategory(androidx.core.app.NotificationCompat.CATEGORY_CALL)
            .setVisibility(androidx.core.app.NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true)
            .setTimeoutAfter(30000)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true);
        try {
            nm.notify(ASK_NOTE, b.build());
        } catch (SecurityException ignored) {}
    }

    private void overLock(Intent intent) {
        if (intent == null || !intent.getBooleanExtra("overLock", false)) return;
        intent.removeExtra("overLock");
        android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (nm != null) nm.cancel(ASK_NOTE);
        shownOverLock = true;
        if (android.os.Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }

    void leaveLock() {
        if (!shownOverLock) return;
        shownOverLock = false;
        if (android.os.Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(false);
            setTurnScreenOn(false);
        } else {
            getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
    }
}
