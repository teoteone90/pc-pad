package it.teo.pcpad;

import android.app.Activity;
import android.content.Context;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.List;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** PC Pad: pagina locale in WebView + ponte verso il PC: prima USB (adb reverse), poi Wi-Fi in TLS. */
public class MainActivity extends Activity {
    static final String USB = "http://127.0.0.1:6090";
    private volatile String via = "";
    private WebView web;
    private String token = "";
    private final List<String> wifiHosts = new ArrayList<>();
    private String pin = "";
    private SSLSocketFactory tls;
    private volatile String lastWifi = null;
    private final ExecutorService fast = Executors.newSingleThreadExecutor();
    private final ExecutorService slow = Executors.newFixedThreadPool(3);
    private Vibrator vib;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        try (InputStream in = getAssets().open("token.txt")) { token = new String(readAll(in), StandardCharsets.UTF_8).trim(); }
        catch (Exception e) { token = ""; }
        loadWifi();
        web = new WebView(this);
        web.setBackgroundColor(0xffcfcec8);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(true);
        web.setLongClickable(false);
        web.setHapticFeedbackEnabled(false);
        web.setOverScrollMode(WebView.OVER_SCROLL_NEVER);
        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.addJavascriptInterface(new Bridge(), "Pad");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
        hideBars();
    }

    /** wifi.txt: prima riga impronta SHA-256 del certificato del PC, poi gli indirizzi. */
    private void loadWifi() {
        try (InputStream in = getAssets().open("wifi.txt")) {
            String[] lines = new String(readAll(in), StandardCharsets.UTF_8).trim().split("\\s+");
            pin = lines[0].toLowerCase();
            for (int i = 1; i < lines.length; i++) wifiHosts.add(lines[i]);
            SSLContext ctx = SSLContext.getInstance("TLS");
            ctx.init(null, new TrustManager[]{ new X509TrustManager() {
                public void checkClientTrusted(X509Certificate[] c, String a) throws CertificateException { throw new CertificateException(); }
                public void checkServerTrusted(X509Certificate[] c, String a) throws CertificateException {
                    try {
                        StringBuilder h = new StringBuilder();
                        for (byte x : MessageDigest.getInstance("SHA-256").digest(c[0].getEncoded())) h.append(String.format("%02x", x & 255));
                        if (!h.toString().equals(pin)) throw new CertificateException("certificato sconosciuto");
                    } catch (java.security.NoSuchAlgorithmException e) { throw new CertificateException(e); }
                }
                public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
            } }, null);
            tls = ctx.getSocketFactory();
        } catch (Exception e) { wifiHosts.clear(); }
    }

    private HttpURLConnection open(String base, String path) throws java.io.IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(base + path).openConnection();
        if (c instanceof HttpsURLConnection) {
            ((HttpsURLConnection) c).setSSLSocketFactory(tls);
            // il nome non conta: vale solo il certificato con l'impronta attesa
            ((HttpsURLConnection) c).setHostnameVerifier((h, s) -> true);
        }
        return c;
    }

    private void hideBars() {
        getWindow().getDecorView().setSystemUiVisibility(5894);
    }

    @Override public void onWindowFocusChanged(boolean f) { super.onWindowFocusChanged(f); if (f) hideBars(); }
    @Override public void onBackPressed() { web.evaluateJavascript("window.__back && window.__back()", v -> { if (!"true".equals(v)) finish(); }); }
    @Override protected void onResume() { super.onResume(); web.onResume(); web.evaluateJavascript("window.__visible && window.__visible(true)", null); }
    @Override protected void onPause() { web.evaluateJavascript("window.__visible && window.__visible(false)", null); web.onPause(); super.onPause(); }
    @Override protected void onDestroy() { fast.shutdownNow(); slow.shutdownNow(); web.destroy(); super.onDestroy(); }

    static byte[] readAll(InputStream in) throws java.io.IOException {
        ByteArrayOutputStream o = new ByteArrayOutputStream();
        byte[] buf = new byte[4096];
        int n;
        while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
        return o.toByteArray();
    }

    class Bridge {
        @JavascriptInterface public void haptic(int ms) {
            if (vib == null || !vib.hasVibrator()) return;
            ms = Math.max(1, Math.min(ms, 60));
            if (android.os.Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE));
            else vib.vibrate(ms);
        }

        @JavascriptInterface public String via() { return via; }

        @JavascriptInterface public String version() { return "1.1"; }

        @JavascriptInterface public void request(final int id, final String method, final String path, final String body) {
            Runnable r = () -> {
                int code = 0; String out = "";
                List<String> bases = new ArrayList<>();
                bases.add(USB);
                String last = lastWifi;
                if (last != null) bases.add(last);
                for (String h : wifiHosts) if (!("https://" + h).equals(last)) bases.add("https://" + h);
                for (String base : bases) {
                    boolean sent = false;
                    try {
                        HttpURLConnection c = open(base, path);
                        c.setConnectTimeout(1500);
                        c.setReadTimeout(8000);
                        c.setRequestMethod(method);
                        c.setRequestProperty("Authorization", "Bearer " + token);
                        boolean hasBody = body != null && !body.isEmpty();
                        byte[] data = hasBody ? body.getBytes(StandardCharsets.UTF_8) : null;
                        if (hasBody) {
                            c.setDoOutput(true);
                            c.setRequestProperty("Content-Type", "application/json");
                            c.setFixedLengthStreamingMode(data.length);
                        }
                        c.connect();
                        // via USB senza cavo la connessione cade solo alla prima lettura: si passa al Wi-Fi
                        sent = !base.equals(USB);
                        if (hasBody) try (OutputStream os = c.getOutputStream()) { os.write(data); }
                        code = c.getResponseCode();
                        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                        out = in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8);
                        if (!base.equals(USB)) lastWifi = base;
                        via = base.equals(USB) ? "USB" : "Wi-Fi";
                        break;
                    } catch (java.net.SocketTimeoutException e) {
                        code = 0; out = "";
                        if (sent) break;  // forse già eseguito: non ripetere l'azione
                    } catch (Exception e) { code = 0; out = ""; }
                }
                final String js = "window.__resp(" + id + "," + code + "," + JSONObject.quote(out) + ")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            };
            try { (path.startsWith("/api/input") ? fast : slow).execute(r); } catch (Exception ignored) { }
        }
    }
}
