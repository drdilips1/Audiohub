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
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.SizeF;
import android.util.TypedValue;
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
 * Home-screen widget "Quote of the day" (look: paper & ribbon). A quote from your highlights on
 * warm paper, a bookmark ribbon in the highlight's colour, the book's cover at the side; Share
 * (the phone's share sheet) and Another quote buttons; tapping the quote opens the book at that
 * passage. Wide (4×2) and small (2×2) layouts. The app hands over the quotes and the settings
 * (InkwellPlayer.setQuotes; Settings → Appearance → Quote widget).
 */
public class QuoteWidget extends AppWidgetProvider {
    static final String PREFS = "inkwell_quotes";
    static final String ACTION_NEXT = "app.inkwell.books.QUOTE_NEXT";
    private static final Set<String> fetching = new HashSet<>();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context, manager, id));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, views(context, manager, id));
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (ACTION_NEXT.equals(intent.getAction())) {
            SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            p.edit().putInt("skip", p.getInt("skip", 0) + 1).apply();
            redraw(context);
            return;
        }
        super.onReceive(context, intent);
    }

    /** Save the quotes ([{ t, title, author, uid, id, c, cover, s }]) and settings, then redraw. */
    static void save(Context context, String json, String opts) {
        Context app = context.getApplicationContext();
        SharedPreferences.Editor e = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("list", json);
        if (opts != null) e.putString("opts", opts);
        e.apply();
        redraw(app);
    }

    static void redraw(Context context) {
        Context app = context.getApplicationContext();
        AppWidgetManager m = AppWidgetManager.getInstance(app);
        int[] ids = m.getAppWidgetIds(new ComponentName(app, QuoteWidget.class));
        for (int id : ids) m.updateAppWidget(id, views(app, m, id));
    }

    private static RemoteViews views(Context context, AppWidgetManager manager, int id) {
        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONObject opts = parse(p.getString("opts", "{}"));
        JSONObject q = current(p, opts);
        if (Build.VERSION.SDK_INT >= 31) {
            Map<SizeF, RemoteViews> sizes = new HashMap<>();
            sizes.put(new SizeF(110f, 110f), build(context, q, opts, true));
            sizes.put(new SizeF(250f, 110f), build(context, q, opts, false));
            return new RemoteViews(sizes);
        }
        int w = manager.getAppWidgetOptions(id).getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
        return build(context, q, opts, w > 0 && w < 230);
    }

    private static RemoteViews build(Context context, JSONObject q, JSONObject opts, boolean small) {
        RemoteViews v = new RemoteViews(context.getPackageName(), small ? R.layout.widget_quote_small : R.layout.widget_quote);
        // See-through 0–60 %.
        int see = Math.max(0, Math.min(60, opts.optInt("alpha", 5)));
        v.setInt(R.id.widget_quote_bg, "setImageAlpha", Math.round(255 * (100 - see) / 100f));
        String size = opts.optString("size", "m");
        float sp = small ? ("s".equals(size) ? 12f : "l".equals(size) ? 14.5f : 13f) : ("s".equals(size) ? 13f : "l".equals(size) ? 16f : 14.5f);
        v.setTextViewTextSize(R.id.widget_quote_text, TypedValue.COMPLEX_UNIT_SP, sp);
        v.setInt(R.id.widget_quote_text, "setMaxLines", small ? ("l".equals(size) ? 4 : 5) : ("l".equals(size) ? 4 : "s".equals(size) ? 6 : 5));
        boolean buttons = opts.optBoolean("buttons", true);
        String link = "app.inkwell.books://quote";
        if (q == null) {
            v.setTextViewText(R.id.widget_quote_text, context.getString(R.string.widget_quote_empty));
            v.setTextViewText(R.id.widget_quote_from, context.getString(R.string.widget_quote));
            v.setInt(R.id.widget_quote_ribbon, "setColorFilter", 0xFFE8C35A);
            v.setViewVisibility(R.id.widget_quote_cover, View.GONE);
            if (!small) {
                v.setViewVisibility(R.id.widget_quote_share, View.GONE);
                v.setViewVisibility(R.id.widget_quote_next, View.GONE);
            }
        } else {
            v.setTextViewText(R.id.widget_quote_text, q.optString("t", ""));
            String from = q.optString("title", "");
            String by = q.optString("author", "");
            v.setTextViewText(R.id.widget_quote_from, small || by.isEmpty() ? from : from + " · " + by);
            v.setInt(R.id.widget_quote_ribbon, "setColorFilter", color(q.optString("c", "")));
            Bitmap cover = cover(context, q.optString("cover", ""));
            if (cover != null) {
                v.setImageViewBitmap(R.id.widget_quote_cover, cover);
                v.setViewVisibility(R.id.widget_quote_cover, View.VISIBLE);
            } else {
                v.setViewVisibility(R.id.widget_quote_cover, View.GONE);
            }
            link += "/" + Uri.encode(q.optString("uid", "")) + "/" + Uri.encode(q.optString("id", ""));
            if (!small) {
                v.setViewVisibility(R.id.widget_quote_share, buttons ? View.VISIBLE : View.GONE);
                v.setViewVisibility(R.id.widget_quote_next, buttons ? View.VISIBLE : View.GONE);
                if (buttons) {
                    String text = q.optString("s", "");
                    if (text.isEmpty()) text = "“" + q.optString("t", "") + "”\n— " + from + (by.isEmpty() ? "" : ", " + by);
                    Intent send = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text);
                    Intent chooser = Intent.createChooser(send, context.getString(R.string.widget_quote_share));
                    chooser.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    v.setOnClickPendingIntent(R.id.widget_quote_share, PendingIntent.getActivity(context, 4, chooser, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                    Intent next = new Intent(context, QuoteWidget.class).setAction(ACTION_NEXT);
                    v.setOnClickPendingIntent(R.id.widget_quote_next, PendingIntent.getBroadcast(context, 5, next, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
                }
            }
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(link));
        intent.setClass(context, MainActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        v.setOnClickPendingIntent(R.id.widget_quote, PendingIntent.getActivity(context, 3, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** The quote for now: the same for the whole day (or 3 hours, or hour), moved on by Another quote. */
    private static JSONObject current(SharedPreferences p, JSONObject opts) {
        try {
            JSONArray a = new JSONArray(p.getString("list", "[]"));
            if (a.length() == 0) return null;
            String every = opts.optString("every", "day");
            long period = "1h".equals(every) ? 3600000L : "3h".equals(every) ? 10800000L : 86400000L;
            java.util.Calendar c = java.util.Calendar.getInstance();
            long local = c.getTimeInMillis() + c.get(java.util.Calendar.ZONE_OFFSET) + c.get(java.util.Calendar.DST_OFFSET);
            long slot = local / period + p.getInt("skip", 0);
            return a.optJSONObject((int) (slot % a.length()));
        } catch (Exception e) {
            return null;
        }
    }

    private static JSONObject parse(String s) {
        try {
            return new JSONObject(s);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static int color(String hex) {
        try {
            return Color.parseColor(hex);
        } catch (Exception e) {
            return 0xFFE8C35A;
        }
    }

    /** The book's cover, kept small with rounded corners; fetched once in the background. */
    private static Bitmap cover(Context context, String url) {
        if (url == null || !url.matches("^https?://.+")) return null;
        File f = new File(context.getCacheDir(), "quote_covers/" + Integer.toHexString(url.hashCode()) + ".png");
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
                Bitmap out = rounded(src, 144, 216, 8);
                f.getParentFile().mkdirs();
                try (FileOutputStream o = new FileOutputStream(f)) {
                    out.compress(Bitmap.CompressFormat.PNG, 100, o);
                }
                redraw(app);
            } catch (Exception ignored) {
                // No cover: the quote shows without it; tried again after the app restarts.
            }
        }).start();
        return null;
    }

    /** Centre-cropped to w×h with rounded corners. */
    private static Bitmap rounded(Bitmap src, int w, int h, float r) {
        float scale = Math.max(w / (float) src.getWidth(), h / (float) src.getHeight());
        Bitmap out = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
        Canvas cv = new Canvas(out);
        BitmapShader sh = new BitmapShader(src, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP);
        android.graphics.Matrix m = new android.graphics.Matrix();
        m.setScale(scale, scale);
        m.postTranslate((w - src.getWidth() * scale) / 2f, (h - src.getHeight() * scale) / 2f);
        sh.setLocalMatrix(m);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setShader(sh);
        cv.drawRoundRect(new RectF(0, 0, w, h), r, r, paint);
        return out;
    }
}
