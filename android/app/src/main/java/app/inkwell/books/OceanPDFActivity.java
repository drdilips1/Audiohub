package app.inkwell.books;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/**
 * Dedicated personal OceanofPDF browser. It shares Android's normal WebView
 * cookie store with other WebViews, but never reads or exports cookies.
 */
public class OceanPDFActivity extends Activity {
    private WebView web;
    private ProgressBar progress;
    private TextView note;
    private TextView importButton;
    private String query = "";
    private boolean searchMode;
    private boolean importedResults;

    private int dp(int value) {
        return (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics()
        );
    }

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        String url = getIntent().getStringExtra("url");
        query = getIntent().getStringExtra("query");
        if (query == null) query = "";
        searchMode = getIntent().getBooleanExtra("searchMode", false);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.rgb(18, 18, 22));

        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(8), dp(24), dp(8), dp(6));

        TextView close = new TextView(this);
        close.setText("Close");
        close.setTextColor(Color.WHITE);
        close.setTextSize(14);
        close.setGravity(Gravity.CENTER);
        close.setPadding(dp(8), 0, dp(12), 0);
        close.setOnClickListener(v -> finish());
        top.addView(close, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)
        ));

        TextView heading = new TextView(this);
        heading.setText(searchMode ? "OceanofPDF search" : getIntent().getStringExtra("title"));
        heading.setTextColor(Color.WHITE);
        heading.setTextSize(15);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        heading.setSingleLine(true);
        top.addView(heading, new LinearLayout.LayoutParams(0, dp(44), 1f));

        importButton = new TextView(this);
        importButton.setText("Import results");
        importButton.setTextColor(Color.WHITE);
        importButton.setTextSize(13);
        importButton.setGravity(Gravity.CENTER);
        importButton.setPadding(dp(8), 0, dp(8), 0);
        importButton.setVisibility(searchMode ? View.VISIBLE : View.GONE);
        importButton.setOnClickListener(v -> importResults());
        top.addView(importButton, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(44)
        ));
        root.addView(top);

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        root.addView(progress, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, dp(3)
        ));

        note = new TextView(this);
        note.setTextColor(Color.WHITE);
        note.setTextSize(12);
        note.setPadding(dp(12), dp(7), dp(12), dp(7));
        note.setVisibility(View.GONE);
        root.addView(note);

        web = new WebView(this);
        root.addView(web, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f
        ));
        setContentView(root);

        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setSupportZoom(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setUserAgentString(
            settings.getUserAgentString().replace("; wv)", ")").replaceAll("Version/[\\d.]+ ", "")
        );

        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(web, true);

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int value) {
                progress.setProgress(value);
                progress.setVisibility(value >= 100 ? View.GONE : View.VISIBLE);
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri target = request.getUrl();
                String scheme = target.getScheme() == null ? "" : target.getScheme();
                // Keep ordinary web navigation in this browser. Never launch arbitrary
                // custom schemes from content returned by the catalogue site.
                return !("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme));
            }

            @Override
            public void onPageFinished(WebView view, String pageUrl) {
                CookieManager.getInstance().flush();
                if (searchMode && pageUrl != null
                    && pageUrl.startsWith("https://oceanofpdf.com/wp-json/wp/v2/search")) {
                    showNote("When the JSON results are visible, tap Import results. If verification appears, complete it normally first.");
                }
            }
        });

        if (url == null || !url.startsWith("https://oceanofpdf.com/")) {
            showNote("Invalid OceanofPDF address.");
            return;
        }
        if (state != null) web.restoreState(state);
        else web.loadUrl(url);
    }

    private void showNote(String message) {
        runOnUiThread(() -> {
            note.setText(message);
            note.setVisibility(View.VISIBLE);
        });
    }

    /** Import only the visible WordPress search JSON after the user taps the button. */
    private void importResults() {
        String current = web.getUrl();
        Uri uri = current == null ? null : Uri.parse(current);
        if (uri == null || !"https".equalsIgnoreCase(uri.getScheme())
            || !"oceanofpdf.com".equalsIgnoreCase(uri.getHost())
            || uri.getPath() == null || !uri.getPath().startsWith("/wp-json/wp/v2/search")) {
            showNote("Open the OceanofPDF search-results JSON page first.");
            return;
        }

        importButton.setEnabled(false);
        String script = "(function(){try{"
            + "var data=JSON.parse(document.body.innerText);"
            + "if(!Array.isArray(data))throw new Error('This page is not a search-results list');"
            + "var items=data.filter(function(x){return x&&x.id&&x.title&&x.url;})"
            + ".map(function(x){return {id:String(x.id),title:String(x.title),url:String(x.url),type:String(x.type||'post')};});"
            + "return JSON.stringify({items:items});"
            + "}catch(e){return JSON.stringify({error:String(e&&e.message||e)});}})()";

        web.evaluateJavascript(script, value -> {
            try {
                Object decoded = new JSONTokener(value).nextValue();
                String json = decoded instanceof String ? (String) decoded : String.valueOf(decoded);
                JSONObject payload = new JSONObject(json);
                if (payload.has("error")) throw new Exception(payload.getString("error"));

                JSONArray raw = payload.optJSONArray("items");
                JSONArray safe = new JSONArray();
                if (raw != null) {
                    for (int i = 0; i < raw.length() && safe.length() < 50; i++) {
                        JSONObject item = raw.optJSONObject(i);
                        if (item == null) continue;
                        String title = item.optString("title", "").trim();
                        String link = item.optString("url", "");
                        Uri book = Uri.parse(link);
                        if (title.isEmpty()
                            || !"https".equalsIgnoreCase(book.getScheme())
                            || !"oceanofpdf.com".equalsIgnoreCase(book.getHost())) continue;
                        JSONObject clean = new JSONObject();
                        clean.put("id", item.optString("id", ""));
                        clean.put("title", title);
                        clean.put("url", book.toString());
                        clean.put("type", item.optString("type", "post"));
                        safe.put(clean);
                    }
                }
                if (safe.length() == 0) throw new Exception("No usable book results were found on this page");
                importedResults = true;
                OceanPDFPlugin.imported(safe, query);
                runOnUiThread(() -> {
                    Toast.makeText(this, safe.length() + " OceanofPDF result(s) added to Audiohub", Toast.LENGTH_LONG).show();
                    finish();
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    importButton.setEnabled(true);
                    showNote("Couldn't import this page: " + e.getMessage());
                });
            }
        });
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        if (web != null) web.saveState(out);
        super.onSaveInstanceState(out);
    }

    @Override
    protected void onDestroy() {
        if (searchMode && !importedResults) OceanPDFPlugin.cancelled(query);
        CookieManager.getInstance().flush();
        if (web != null) {
            web.stopLoading();
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
