package app.inkwell.books;

import java.net.InetAddress;
import java.net.UnknownHostException;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;
import okhttp3.Dns;
import okhttp3.HttpUrl;
import okhttp3.OkHttpClient;
import okhttp3.dnsoverhttps.DnsOverHttps;

/**
 * Sites some networks block by DNS: looked up through Google's DNS over HTTPS, then Cloudflare's, then
 * the phone's own. For the hosts in HOSTS, or for every host when Settings → Network → Secure DNS is on
 * (all). Otherwise requests keep the phone's normal DNS.
 */
final class DohClient {
    static final Pattern HOSTS = Pattern.compile("(^|\\.)mangadex\\.(org|network)$", Pattern.CASE_INSENSITIVE);
    /** Settings → Network → Secure DNS: every host. */
    static volatile boolean all = false;

    static boolean wants(String host) {
        if (host == null || host.isEmpty() || "localhost".equalsIgnoreCase(host)) return false; // the app's own pages
        return all || HOSTS.matcher(host).find();
    }

    private static OkHttpClient client;

    static synchronized OkHttpClient get() {
        if (client != null) return client;
        OkHttpClient boot = new OkHttpClient.Builder().connectTimeout(10, TimeUnit.SECONDS).readTimeout(10, TimeUnit.SECONDS).build();
        Dns google = doh(boot, "https://dns.google/dns-query", "8.8.8.8", "8.8.4.4");
        Dns cloudflare = doh(boot, "https://cloudflare-dns.com/dns-query", "1.1.1.1", "1.0.0.1");
        Dns chain = host -> {
            for (Dns d : new Dns[] { google, cloudflare }) {
                try {
                    List<InetAddress> a = d.lookup(host);
                    if (!a.isEmpty()) return a;
                } catch (Exception ignored) {
                }
            }
            return Dns.SYSTEM.lookup(host);
        };
        client = new OkHttpClient.Builder()
            .dns(chain)
            .connectTimeout(15, TimeUnit.SECONDS)
            .readTimeout(30, TimeUnit.SECONDS)
            .build();
        return client;
    }

    private static Dns doh(OkHttpClient boot, String url, String... ips) {
        try {
            InetAddress[] hosts = new InetAddress[ips.length];
            for (int i = 0; i < ips.length; i++) hosts[i] = InetAddress.getByName(ips[i]);
            return new DnsOverHttps.Builder().client(boot).url(HttpUrl.get(url)).bootstrapDnsHosts(Arrays.asList(hosts)).build();
        } catch (UnknownHostException e) {
            return Dns.SYSTEM;
        }
    }

    private DohClient() {}
}
