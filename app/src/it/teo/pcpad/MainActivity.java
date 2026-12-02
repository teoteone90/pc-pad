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
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** PC Pad: pagina locale in WebView + ponte HTTP verso il server sul PC (USB via adb reverse). */
public class MainActivity extends Activity {
    static final String[] HOSTS = {"127.0.0.1:6090"};
    private WebView web;
    private String token = "";
    private volatile int hostIdx = 0;
    private final ExecutorService fast = Executors.newSingleThreadExecutor();
    private final ExecutorService slow = Executors.newFixedThreadPool(3);
    private Vibrator vib;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        vib = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        try (InputStream in = getAssets().open("token.txt")) { token = new String(readAll(in), StandardCharsets.UTF_8).trim(); }
        catch (Exception e) { token = ""; }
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

        @JavascriptInterface public String version() { return "1.0"; }

        @JavascriptInterface public void request(final int id, final String method, final String path, final String body) {
            Runnable r = () -> {
                int code = 0; String out = "";
                for (int t = 0; t < HOSTS.length && code == 0; t++) {
                    int i = (hostIdx + t) % HOSTS.length;
                    try {
                        HttpURLConnection c = (HttpURLConnection) new URL("http://" + HOSTS[i] + path).openConnection();
                        c.setConnectTimeout(1500);
                        c.setReadTimeout(8000);
                        c.setRequestMethod(method);
                        c.setRequestProperty("Authorization", "Bearer " + token);
                        if (body != null && !body.isEmpty()) {
                            c.setDoOutput(true);
                            c.setRequestProperty("Content-Type", "application/json");
                            byte[] data = body.getBytes(StandardCharsets.UTF_8);
                            c.setFixedLengthStreamingMode(data.length);
                            try (OutputStream os = c.getOutputStream()) { os.write(data); }
                        }
                        code = c.getResponseCode();
                        InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream();
                        out = in == null ? "" : new String(readAll(in), StandardCharsets.UTF_8);
                        hostIdx = i;
                    } catch (Exception e) { code = 0; out = ""; }
                }
                final String js = "window.__resp(" + id + "," + code + "," + JSONObject.quote(out) + ")";
                runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
            };
            try { (path.startsWith("/api/input") ? fast : slow).execute(r); } catch (Exception ignored) { }
        }
    }
}
