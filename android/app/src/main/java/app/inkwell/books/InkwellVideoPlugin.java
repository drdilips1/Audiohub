package app.inkwell.books;

import android.content.Intent;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Iterator;
import org.json.JSONObject;

/**
 * Films and series based on a book (the book page's "On screen"), played full screen in the app
 * (VideoActivity, Media3). { url, title, sub, id, start (s), headers, subtitles: [{ url, lang, label }] }.
 * When the screen closes: a "closed" event with { id, position, duration } (seconds), so the place is kept.
 */
@CapacitorPlugin(name = "InkwellVideo")
public class InkwellVideoPlugin extends Plugin {

    private static InkwellVideoPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    static void closed(String id, double position, double duration, String error) {
        if (instance == null) return;
        JSObject o = new JSObject();
        o.put("id", id);
        o.put("position", position);
        o.put("duration", duration);
        if (error != null) o.put("error", error);
        instance.notifyListeners("closed", o, true);
    }

    @PluginMethod
    public void play(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) {
            call.reject("No link to play");
            return;
        }
        Intent i = new Intent(getContext(), VideoActivity.class);
        i.putExtra("url", url);
        i.putExtra("title", call.getString("title", ""));
        i.putExtra("sub", call.getString("sub", ""));
        i.putExtra("id", call.getString("id", url));
        Double start = call.getDouble("start", 0.0);
        i.putExtra("start", start == null ? 0.0 : start);
        HashMap<String, String> headers = new HashMap<>();
        JSObject hs = call.getObject("headers", new JSObject());
        if (hs != null) {
            Iterator<String> keys = hs.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = hs.optString(k, null);
                if (v != null) headers.put(k, v);
            }
        }
        i.putExtra("headers", headers);
        ArrayList<String> subUrls = new ArrayList<>();
        ArrayList<String> subLangs = new ArrayList<>();
        ArrayList<String> subLabels = new ArrayList<>();
        JSArray subs = call.getArray("subtitles", new JSArray());
        if (subs != null) {
            for (int k = 0; k < subs.length(); k++) {
                JSONObject s = subs.optJSONObject(k);
                if (s == null || s.optString("url", "").isEmpty()) continue;
                subUrls.add(s.optString("url"));
                subLangs.add(s.optString("lang", ""));
                subLabels.add(s.optString("label", s.optString("lang", "Subtitles")));
            }
        }
        i.putStringArrayListExtra("subUrls", subUrls);
        i.putStringArrayListExtra("subLangs", subLangs);
        i.putStringArrayListExtra("subLabels", subLabels);
        getActivity().startActivity(i);
        call.resolve();
    }
}
