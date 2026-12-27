package app.inkwell.books;

import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.util.HashMap;
import java.util.Map;
import okhttp3.Request;
import okhttp3.Response;

/** The app's web view: pictures and pages from the hosts DohClient handles (MangaDex, or all with Secure DNS on) fetched through it. */
public class DohWebViewClient extends BridgeWebViewClient {
    public DohWebViewClient(Bridge bridge) {
        super(bridge);
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String host = request.getUrl().getHost();
        // Not audio / video: those ask for byte ranges, which stay on the normal path.
        boolean ranged = false;
        for (String k : request.getRequestHeaders().keySet()) if ("range".equalsIgnoreCase(k)) ranged = true;
        String scheme = request.getUrl().getScheme();
        boolean web = "https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme);
        if (!web || ranged || !"GET".equalsIgnoreCase(request.getMethod()) || !DohClient.wants(host)) return super.shouldInterceptRequest(view, request);
        try {
            Request.Builder rb = new Request.Builder().url(request.getUrl().toString());
            for (Map.Entry<String, String> h : request.getRequestHeaders().entrySet()) {
                if (!"origin".equalsIgnoreCase(h.getKey())) rb.header(h.getKey(), h.getValue());
            }
            Response res = DohClient.get().newCall(rb.build()).execute();
            String type = res.header("Content-Type", "application/octet-stream");
            String mime = type.split(";")[0].trim();
            String charset = type.contains("charset=") ? type.substring(type.indexOf("charset=") + 8).trim() : null;
            Map<String, String> headers = new HashMap<>();
            headers.put("Access-Control-Allow-Origin", "*");
            String cache = res.header("Cache-Control");
            if (cache != null) headers.put("Cache-Control", cache);
            String reason = res.message().isEmpty() ? "OK" : res.message();
            return new WebResourceResponse(mime, charset, res.code(), reason, headers, res.body() != null ? res.body().byteStream() : null);
        } catch (Exception e) {
            return super.shouldInterceptRequest(view, request);
        }
    }
}
