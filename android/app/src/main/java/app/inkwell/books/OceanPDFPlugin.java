package app.inkwell.books;

import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONArray;

/**
 * Private, user-initiated OceanofPDF catalogue access.
 *
 * Search is performed by navigating the in-app WebView to the public WordPress
 * search endpoint. The user completes any site verification manually, then
 * explicitly taps Import results. No challenge tokens or cookies are extracted.
 */
@CapacitorPlugin(name = "OceanPDF")
public class OceanPDFPlugin extends Plugin {
    private static OceanPDFPlugin instance;

    @Override
    public void load() {
        instance = this;
    }

    @PluginMethod
    public void search(PluginCall call) {
        String query = call.getString("query", "").trim();
        if (query.isEmpty() || query.length() > 200) {
            call.reject("Enter a search term (up to 200 characters)");
            return;
        }

        String url = Uri.parse("https://oceanofpdf.com/wp-json/wp/v2/search")
            .buildUpon()
            .appendQueryParameter("search", query)
            .build()
            .toString();

        Intent intent = new Intent(getContext(), OceanPDFActivity.class);
        intent.putExtra("url", url);
        intent.putExtra("query", query);
        intent.putExtra("searchMode", true);
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject("Couldn't open OceanofPDF: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void openBook(PluginCall call) {
        String url = call.getString("url", "");
        String title = call.getString("title", "OceanofPDF");
        Uri uri;
        try {
            uri = Uri.parse(url);
        } catch (Exception e) {
            call.reject("Invalid book link");
            return;
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())
            || !"oceanofpdf.com".equalsIgnoreCase(uri.getHost())) {
            call.reject("Only OceanofPDF book pages can be opened here");
            return;
        }

        Intent intent = new Intent(getContext(), OceanPDFActivity.class);
        intent.putExtra("url", uri.toString());
        intent.putExtra("title", title);
        intent.putExtra("searchMode", false);
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (Exception e) {
                call.reject("Couldn't open the book page: " + e.getMessage());
            }
        });
    }

    static void imported(JSONArray items, String query) {
        OceanPDFPlugin plugin = instance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("items", items);
        payload.put("query", query == null ? "" : query);
        plugin.notifyListeners("results", payload, true);
    }

    static void cancelled(String query) {
        OceanPDFPlugin plugin = instance;
        if (plugin == null) return;
        JSObject payload = new JSObject();
        payload.put("query", query == null ? "" : query);
        plugin.notifyListeners("cancelled", payload, true);
    }
}
