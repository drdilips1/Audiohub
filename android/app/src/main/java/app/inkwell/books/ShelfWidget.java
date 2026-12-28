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
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Home-screen library widget ("Continue" shelf, like Ink & Echo's): the covers of the books you're in
 * the middle of, newest first; tapping one opens it in the app (app.inkwell.books://shelf/uid).
 * Wide (4 books) and small (2 books) layouts. The app hands over the list (InkwellPlayer.setShelf).
 */
public class ShelfWidget extends AppWidgetProvider {
    static final String PREFS = "inkwell_shelf";
    private static final Set<String> fetching = new HashSet<>();
    private static final int[] SLOT = { R.id.sw_slot0, R.id.sw_slot1, R.id.sw_slot2, R.id.sw_slot3 };
    private static final int[] COVER = { R.id.sw_cover0, R.id.sw_cover1, R.id.sw_cover2, R.id.sw_cover3 };
    private static final int[] TITLE = { R.id.sw_title0, R.id.sw_title1, R.id.sw_title2, R.id.sw_title3 };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context, manager, id));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, views(context, manager, id));
    }

    /** Save the books ([{ uid, title, cover }]) and redraw. */
    static void save(Context context, String json) {
        Context app = context.getApplicationContext();
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("list", json).apply();
        redraw(app);
    }

    static void redraw(Context context) {
        Context app = context.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        int[] ids = m.getAppWidgetIds(new ComponentName(app, ShelfWidget.class));
        for (int id : ids) m.updateAppWidget(id, views(app, m, id));
    }

    private static RemoteViews views(Context context, AppWidgetManager manager, int id) {
        JSONArray list = books(context);
        if (Build.VERSION.SDK_INT >= 31) {
            Map<SizeF, RemoteViews> sizes = new HashMap<>();
            sizes.put(new SizeF(110f, 110f), build(context, list, true));
            sizes.put(new SizeF(250f, 110f), build(context, list, false));
            return new RemoteViews(sizes);
        }
        int w = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
        return build(context, list, w > 0 && w < 230);
    }

    private static JSONArray books(Context context) {
        try {
            return new JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("list", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    private static RemoteViews build(Context context, JSONArray list, boolean small) {
        RemoteViews v = new RemoteViews(context.getPackageName(), small ? R.layout.widget_shelf_small : R.layout.widget_shelf);
        int slots = small ? 2 : 4;
        boolean empty = list.length() == 0;
        v.setViewVisibility(R.id.sw_empty, empty ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.sw_row, empty ? View.GONE : View.VISIBLE);
        for (int i = 0; i < slots; i++) {
            JSONObject b = list.optJSONObject(i);
            if (b == null) {
                v.setViewVisibility(SLOT[i], View.INVISIBLE);
                continue;
            }
            v.setViewVisibility(SLOT[i], View.VISIBLE);
            v.setTextViewText(TITLE[i], b.optString("title", ""));
            Bitmap cover = cover(context, b.optString("cover", ""));
            if (cover != null) {
                v.setImageViewBitmap(COVER[i], cover);
                v.setViewVisibility(COVER[i], View.VISIBLE);
            } else {
                v.setViewVisibility(COVER[i], View.GONE);
            }
            Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("app.inkwell.books://shelf/" + Uri.encode(b.optString("uid", ""))));
            open.setClass(context, MainActivity.class);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            v.setOnClickPendingIntent(SLOT[i], PendingIntent.getActivity(context, 40 + i, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        // The heading and an empty widget open the Library.
        Intent lib = new Intent(Intent.ACTION_VIEW, Uri.parse("app.inkwell.books://shelf"));
        lib.setClass(context, MainActivity.class);
        lib.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(context, 39, lib, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.sw_head, pi);
        v.setOnClickPendingIntent(R.id.sw_empty, pi);
        return v;
    }

    /** A book's cover, kept small with rounded corners; fetched once in the background. */
    private static Bitmap cover(Context context, String url) {
        if (url == null || !url.matches("^https?://.+")) return null;
        File f = new File(context.getCacheDir(), "shelf_covers/" + Integer.toHexString(url.hashCode()) + ".png");
        if (f.exists()) {
            Bitmap b = BitmapFactory.decodeFile(f.getAbsolutePath());
            if (b != null) return b;
        }
        synchronized (fetching) {
            if (!fetching.add(url)) return null;
        }
        Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                HttpURLConnection con = (HttpURLConnection) new URL(url).openConnection();
                con.setConnectTimeout(10000);
                con.setReadTimeout(15000);
                con.setInstanceFollowRedirects(true);
                Bitmap src;
                try (InputStream in = con.getInputStream()) {
                    src = BitmapFactory.decodeStream(in);
                }
                if (src == null) return;
                Bitmap out = rounded(src, 240, 14);
                f.getParentFile().mkdirs();
                try (FileOutputStream o = new FileOutputStream(f)) {
                    out.compress(Bitmap.CompressFormat.PNG, 100, o);
                }
                redraw(app);
            } catch (Exception ignored) {
                // No cover: the title shows in its place; tried again after the app restarts.
            } finally {
                synchronized (fetching) {
                    fetching.remove(url);
                }
            }
        }).start();
        return null;
    }

    /** Scaled to width w (its own shape kept: square audiobook or tall book) with rounded corners. */
    private static Bitmap rounded(Bitmap src, int w, float r) {
        int h = Math.max(1, Math.round(w * src.getHeight() / (float) src.getWidth()));
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(out);
        BitmapShader sh = new BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        android.graphics.Matrix m = new android.graphics.Matrix();
        float s = w / (float) src.getWidth();
        m.setScale(s, s);
        sh.setLocalMatrix(m);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(sh);
        cv.drawRoundRect(new RectF(0, 0, w, h), r, r, paint);
        return out;
    }
}
