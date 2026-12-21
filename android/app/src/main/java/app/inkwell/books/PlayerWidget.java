package app.inkwell.books;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.widget.RemoteViews;
import androidx.annotation.Nullable;
import androidx.core.content.ContextCompat;
import com.google.common.util.concurrent.FutureCallback;
import com.google.common.util.concurrent.Futures;
import com.google.common.util.concurrent.ListenableFuture;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONObject;

/**
 * Home-screen player widget (issue #20): the book's cover, title, chapter and time left, play / pause,
 * skip back / forward and (4×3) chapters, speed and sleep. 4×1, 4×2 and 4×3 layouts, picked by the
 * widget's height. Battery: never on a timer — redrawn only when the app says what it shows changed
 * (about once a minute while playing), and not at all when no widget is on the home screen.
 */
public class PlayerWidget extends AppWidgetProvider {
    static final String ACTION = "app.inkwell.books.PLAYER_WIDGET";
    private static final String PREFS = "playerWidget";
    // Small enough for the launcher (a widget update is one parcel, ~1 MB at most).
    private static final int COVER_PX = 240;

    @Nullable
    private static Bitmap cover;
    private static String coverFor = "";
    private static String coverLoading = "";
    @Nullable
    private static androidx.media3.common.util.BitmapLoader loader;

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        refresh(context);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle newOptions) {
        refresh(context);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION.equals(intent.getAction())) {
            String what = intent.getStringExtra("do");
            if (what == null) return;
            if ("open".equals(what)) {
                openApp(context, "player");
                return;
            }
            // Nothing loaded (the app is closed): play opens it and carries on with the last book.
            if (!InkwellPlayerPlugin.widgetDo(what)) openApp(context, "toggle".equals(what) ? "resume" : "player");
            return;
        }
        super.onReceive(context, intent);
    }

    /** The app's latest "what to show"; redraws the widgets there are. */
    static void save(Context ctx, JSONObject info) {
        Context app = ctx.getApplicationContext();
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("info", info.toString()).apply();
        new Handler(Looper.getMainLooper()).post(() -> refresh(app));
    }

    /** Play / pause straight from the player, so the widget is right even when the app is gone. */
    static void setPlaying(Context ctx, boolean playing) {
        Context app = ctx.getApplicationContext();
        int[] ids = AppWidgetManager.getInstance(app).getAppWidgetIds(new ComponentName(app, PlayerWidget.class));
        if (ids == null || ids.length == 0) return;
        JSONObject info = read(app);
        if (info.optBoolean("playing", false) == playing) return;
        try {
            info.put("playing", playing);
        } catch (Exception ignored) {}
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("info", info.toString()).apply();
        refresh(app);
    }

    static void refresh(Context ctx) {
        Context app = ctx.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        int[] ids = m.getAppWidgetIds(new ComponentName(app, PlayerWidget.class));
        if (ids == null || ids.length == 0) return; // no widget: no work
        JSONObject info = read(app);
        String art = null;
        try {
            art = InkwellPlayerPlugin.widgetArtwork();
        } catch (Exception ignored) {}
        if (art != null && !art.equals(coverFor) && !art.equals(coverLoading)) loadCover(app, art);
        if (cover == null && art == null) cover = savedCover(app); // after a restart: the last one
        draw(app, m, ids, info);
    }

    private static JSONObject read(Context app) {
        SharedPreferences sp = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            return new JSONObject(sp.getString("info", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void draw(Context app, AppWidgetManager m, int[] ids, JSONObject info) {
        for (int id : ids) {
            try {
                Bundle o = m.getAppWidgetOptions(id);
                int h = o == null ? 0 : o.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
                int size = h > 0 && h < 100 ? 1 : h >= 190 ? 3 : 2;
                m.updateAppWidget(id, views(app, size, info));
            } catch (Exception ignored) {
                // A launcher refusing one update must never take the player down.
            }
        }
    }

    private static RemoteViews views(Context app, int size, JSONObject info) {
        int layout = size == 1 ? R.layout.widget_player_small : size == 3 ? R.layout.widget_player_large : R.layout.widget_player;
        RemoteViews v = new RemoteViews(app.getPackageName(), layout);
        String title = info.optString("title", "");
        String author = info.optString("author", "");
        String chapter = info.optString("chapter", "");
        String chapterName = info.optString("chapterName", "");
        String left = info.optString("left", "");
        boolean playing = info.optBoolean("playing", false);

        if (title.isEmpty()) {
            v.setTextViewText(R.id.pw_title, "AudioYam");
            v.setTextViewText(R.id.pw_sub, app.getString(R.string.widget_player_empty));
        } else {
            v.setTextViewText(R.id.pw_title, title);
            if (size == 1) v.setTextViewText(R.id.pw_sub, join(author, chapter));
            else if (size == 2) v.setTextViewText(R.id.pw_sub, author);
            else v.setTextViewText(R.id.pw_sub, join(author, info.optString("narrator", "")));
        }
        if (size >= 2) {
            String sub2 = size == 2 ? join(chapter, left) : (chapterName.isEmpty() ? chapter : join(chapter, "“" + chapterName + "”"));
            v.setTextViewText(R.id.pw_sub2, sub2);
            v.setViewVisibility(R.id.pw_sub2, sub2.isEmpty() ? View.GONE : View.VISIBLE);
            v.setProgressBar(R.id.pw_progress, 1000, (int) Math.round(info.optDouble("progress", 0) * 1000), false);
        }
        if (size == 3) {
            String speed = info.optString("speed", "");
            String sleep = info.optString("sleep", "");
            v.setTextViewText(R.id.pw_speed, speed.isEmpty() ? "1×" : speed);
            v.setTextViewText(R.id.pw_sleep, sleep.isEmpty() ? "Sleep" : sleep);
            v.setTextViewText(R.id.pw_chno, chapter);
            v.setTextViewText(R.id.pw_left, left.isEmpty() ? "" : left + " in chapter");
            v.setOnClickPendingIntent(R.id.pw_speed, button(app, "speed"));
            v.setOnClickPendingIntent(R.id.pw_sleep, button(app, "sleep"));
            v.setOnClickPendingIntent(R.id.pw_prev, button(app, "prevch"));
            v.setOnClickPendingIntent(R.id.pw_next, button(app, "nextch"));
        }
        if (cover != null) v.setImageViewBitmap(R.id.pw_cover, cover);
        else v.setImageViewResource(R.id.pw_cover, R.drawable.pw_cover_empty);
        v.setImageViewResource(R.id.pw_play, playing ? R.drawable.ic_pw_pause : R.drawable.ic_pw_play);
        v.setOnClickPendingIntent(R.id.pw_play, button(app, "toggle"));
        v.setOnClickPendingIntent(R.id.pw_back, button(app, "back"));
        if (size >= 2) v.setOnClickPendingIntent(R.id.pw_fwd, button(app, "fwd"));
        v.setOnClickPendingIntent(R.id.pw_cover, button(app, "open"));
        return v;
    }

    private static String join(String a, String b) {
        if (a == null || a.isEmpty()) return b == null ? "" : b;
        if (b == null || b.isEmpty()) return a;
        return a + " · " + b;
    }

    private static final String[] DOS = {"toggle", "back", "fwd", "prevch", "nextch", "speed", "sleep", "open"};

    private static PendingIntent button(Context app, String what) {
        Intent i = new Intent(app, PlayerWidget.class).setAction(ACTION).putExtra("do", what);
        int code = 7100 + java.util.Arrays.asList(DOS).indexOf(what);
        return PendingIntent.getBroadcast(app, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void openApp(Context ctx, String link) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("app.inkwell.books://" + link));
        intent.setClass(ctx, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        ctx.startActivity(intent);
    }

    // ------------------------------------------------------------------ the cover

    private static void loadCover(Context app, String art) {
        coverLoading = art;
        try {
            if (loader == null) loader = InkwellPlayerPlugin.smallCovers(app);
            ListenableFuture<Bitmap> f = loader.loadBitmap(Uri.parse(art));
            Futures.addCallback(f, new FutureCallback<Bitmap>() {
                @Override
                public void onSuccess(Bitmap b) {
                    coverLoading = "";
                    if (b == null) return;
                    cover = rounded(b);
                    coverFor = art;
                    keepCover(app, cover);
                    refresh(app);
                }

                @Override
                public void onFailure(Throwable t) {
                    coverLoading = "";
                    coverFor = art; // not asked again for this book
                }
            }, ContextCompat.getMainExecutor(app));
        } catch (Exception | OutOfMemoryError e) {
            coverLoading = "";
            coverFor = art;
        }
    }

    /** The cover at COVER_PX, square, with the card's rounded corners (a widget can't round an image). */
    private static Bitmap rounded(Bitmap src) {
        int side = Math.min(src.getWidth(), src.getHeight());
        int x = (src.getWidth() - side) / 2, y = (src.getHeight() - side) / 2;
        Bitmap sq = Bitmap.createBitmap(src, x, y, side, side);
        Bitmap scaled = Bitmap.createScaledBitmap(sq, COVER_PX, COVER_PX, true);
        Bitmap out = Bitmap.createBitmap(COVER_PX, COVER_PX, Bitmap.Config.ARGB_8888);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setShader(new BitmapShader(scaled, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP));
        float r = COVER_PX * 0.12f;
        new Canvas(out).drawRoundRect(new RectF(0, 0, COVER_PX, COVER_PX), r, r, p);
        return out;
    }

    private static File coverFile(Context app) {
        return new File(app.getCacheDir(), "widget-cover.png");
    }

    private static void keepCover(Context app, Bitmap b) {
        try (FileOutputStream os = new FileOutputStream(coverFile(app))) {
            b.compress(Bitmap.CompressFormat.PNG, 100, os);
        } catch (Exception ignored) {}
    }

    @Nullable
    private static Bitmap savedCover(Context app) {
        try {
            File f = coverFile(app);
            return f.exists() ? BitmapFactory.decodeFile(f.getPath()) : null;
        } catch (Exception | OutOfMemoryError e) {
            return null;
        }
    }
}
