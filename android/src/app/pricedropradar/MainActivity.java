package app.pricedropradar;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Price Drop Radar Android shell: bundles app/www/ in assets/www/, exposes window.PDRAndroid
 * for pinned-HTTPS PC Link (direct Claude/Gemini chat + sync) and self-updating APKs.
 */
public class MainActivity extends Activity {
    private static final int PICK_FILE = 1, NOTIFY = 2, SAVE_FILE = 3;
    private static final String PC_PREFS = "pclink";
    static final long INSTALL_AFTER_MS = 5 * 60_000L;
    static volatile boolean visible;

    private volatile String pageHost = Assets.HOST;
    private boolean allowAfterNotify;
    private boolean ownScreenOnTop;
    private WebView web;
    private android.widget.FrameLayout root;
    private ValueCallback<Uri[]> fileCallback;

    private final Updater.Listener updateListener = () -> runOnUiThread(() -> {
        if (web != null) web.evaluateJavascript("window.PDRUpdateState&&PDRUpdateState()", null);
    });

    private List<PcLink> loadPcs() {
        SharedPreferences p = getSharedPreferences(PC_PREFS, MODE_PRIVATE);
        return PcLink.decode(p.getString("pcs", ""));
    }

    private void savePcs(List<PcLink> pcs) {
        getSharedPreferences(PC_PREFS, MODE_PRIVATE).edit().putString("pcs", PcLink.encode(pcs)).apply();
    }

    private PcLink activePcChain() {
        return PcLink.chain(loadPcs());
    }

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0B1120"));
        root = new android.widget.FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#0B1120"));
        root.addView(web, new android.widget.FrameLayout.LayoutParams(-1, -1));
        root.setOnApplyWindowInsetsListener((v, in) -> {
            int[] p = insets(in);
            v.setPadding(p[0], p[1], p[2], p[3]);
            return in;
        });
        setContentView(root);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setTextZoom(100);
        web.addJavascriptInterface(new Bridge(), "PDRAndroid");

        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!Assets.HOST.equalsIgnoreCase(u.getHost())) return null;
                return asset(u.getPath());
            }
            @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap icon) {
                try { pageHost = Uri.parse(url).getHost(); } catch (Exception e) { pageHost = null; }
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (!r.isForMainFrame()) return false;
                if ("https".equals(u.getScheme()) && Assets.ownPage(u.getHost())) return false;
                try { ownScreenOnTop = true; startActivity(new Intent(Intent.ACTION_VIEW, u)); }
                catch (Exception e) { ownScreenOnTop = false; }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { ownScreenOnTop = true; startActivityForResult(i, PICK_FILE); }
                catch (Exception e) { ownScreenOnTop = false; fileCallback = null; cb.onReceiveValue(null); return false; }
                return true;
            }
        });

        if (saved == null || web.restoreState(saved) == null) web.loadUrl(Assets.ORIGIN + "index.html");
    }

    private WebResourceResponse asset(String urlPath) {
        String p = Assets.path(urlPath);
        Map<String, String> h = new HashMap<>();
        h.put("Cache-Control", "no-cache");
        if (p != null) {
            try {
                InputStream in = getAssets().open(p);
                String mime = Assets.mime(p);
                return new WebResourceResponse(mime, Assets.isText(mime) ? "UTF-8" : null, 200, "OK", h, in);
            } catch (Exception ignored) { }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", h, new ByteArrayInputStream(new byte[0]));
    }

    @SuppressWarnings("deprecation")
    private static int[] insets(WindowInsets in) {
        if (Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets bars = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            android.graphics.Insets ime = in.getInsets(WindowInsets.Type.ime());
            return new int[]{bars.left, bars.top, bars.right, Math.max(bars.bottom, ime.bottom)};
        }
        return new int[]{in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom()};
    }

    @Override protected void onStart() { super.onStart(); Updater.InstallLater.cancel(this); }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        ownScreenOnTop = false;
        Updater.cancelReadyNotice(this);
        if (web != null) web.onResume();
        Updater.check(getApplicationContext(), activePcChain(), false, updateListener);
    }

    @Override protected void onPause() {
        visible = false;
        if (web != null) web.onPause();
        super.onPause();
    }

    @Override protected void onStop() {
        super.onStop();
        if (!isChangingConfigurations() && !ownScreenOnTop && fileCallback == null) {
            Updater.InstallLater.schedule(this, INSTALL_AFTER_MS);
        }
    }

    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req == PICK_FILE && fileCallback != null) {
            Uri u = res == RESULT_OK && data != null ? data.getData() : null;
            fileCallback.onReceiveValue(u == null ? null : new Uri[]{u});
            fileCallback = null;
        }
        if (req == SAVE_FILE && res == RESULT_OK && data != null && data.getData() != null) {
            Uri u = data.getData();
            new Thread(() -> {
                File f = new File(getCacheDir(), "backup.json");
                try (InputStream in = new FileInputStream(f); OutputStream o = getContentResolver().openOutputStream(u, "wt")) {
                    if (o != null) {
                        byte[] buf = new byte[65536]; int n;
                        while ((n = in.read(buf)) > 0) o.write(buf, 0, n);
                    }
                } catch (Exception ignored) { }
            }).start();
        }
    }

    @Override public void onRequestPermissionsResult(int req, String[] perms, int[] res) {
        if (req == NOTIFY) {
            if (res.length > 0) getSharedPreferences("asked", MODE_PRIVATE).edit().putBoolean("notify", true).apply();
            if (allowAfterNotify) { allowAfterNotify = false; openUnknownSources(); }
        }
    }

    private boolean needNotifications() {
        return Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
            && !getSharedPreferences("asked", MODE_PRIVATE).getBoolean("notify", false);
    }

    private void openUnknownSources() {
        try { ownScreenOnTop = true; startActivity(new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()))); }
        catch (Exception e) { ownScreenOnTop = false; }
    }

    private void evalJs(String js) {
        runOnUiThread(() -> { if (web != null) web.evaluateJavascript(js, null); });
    }

    class Bridge {
        @JavascriptInterface public boolean isApp() { return Assets.ownPage(pageHost); }
        @JavascriptInterface public String updateStatus() { return Assets.ownPage(pageHost) ? Updater.status(getApplicationContext()) : ""; }
        @JavascriptInterface public void updateCheck() {
            if (!Assets.ownPage(pageHost)) return;
            Updater.check(getApplicationContext(), activePcChain(), true, updateListener);
        }
        @JavascriptInterface public void updateAllow() {
            if (!Assets.ownPage(pageHost)) return;
            runOnUiThread(() -> {
                if (needNotifications()) { allowAfterNotify = true; requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, NOTIFY); }
                else openUnknownSources();
            });
        }
        @JavascriptInterface public void updateInstall() {
            if (!Assets.ownPage(pageHost)) return;
            final Context app = getApplicationContext();
            new Thread(() -> Updater.install(app), "pdr-install").start();
        }

        @JavascriptInterface public String pcList() {
            return Assets.ownPage(pageHost) ? PcLink.toJsonArray(loadPcs()) : "[]";
        }

        @JavascriptInterface public void pcForget(String fp) {
            if (!Assets.ownPage(pageHost) || fp == null) return;
            List<PcLink> kept = new ArrayList<>();
            for (PcLink p : loadPcs()) if (!fp.equals(p.fp)) kept.add(p);
            savePcs(kept);
        }

        @JavascriptInterface public void pcFind() {
            if (!Assets.ownPage(pageHost)) return;
            new Thread(() -> evalJs("window.PDRPcFound&&PDRPcFound(" + PcLink.discoverJson() + ")"), "pdr-find").start();
        }

        @JavascriptInterface public void pcPair(String host, int port, String code) {
            if (!Assets.ownPage(pageHost)) return;
            new Thread(() -> {
                try {
                    PcLink paired = PcLink.pair(host, port > 0 ? port : PcLink.PORT, code, Build.MODEL);
                    savePcs(PcLink.withPaired(loadPcs(), paired));
                    evalJs("window.PDRPcPaired&&PDRPcPaired(true," + Assets.quote(paired.name) + ")");
                } catch (Exception e) {
                    evalJs("window.PDRPcPaired&&PDRPcPaired(false," + Assets.quote(e.getMessage()) + ")");
                }
            }, "pdr-pair").start();
        }

        @JavascriptInterface public void pcGet(String path, String cbId) {
            if (!Assets.ownPage(pageHost) || cbId == null || !cbId.matches("[A-Za-z0-9_]+")) return;
            new Thread(() -> {
                try {
                    PcLink chain = activePcChain();
                    if (chain == null) throw new Exception("No PC paired");
                    String body = chain.get(path, 25_000);
                    evalJs("window." + cbId + "&&window." + cbId + "(true," + Assets.quote(body) + ")");
                } catch (Exception e) {
                    evalJs("window." + cbId + "&&window." + cbId + "(false," + Assets.quote(e.getMessage()) + ")");
                }
            }, "pdr-get").start();
        }

        @JavascriptInterface public void pcPost(String path, String jsonBody, String cbId) {
            if (!Assets.ownPage(pageHost) || cbId == null || !cbId.matches("[A-Za-z0-9_]+")) return;
            new Thread(() -> {
                try {
                    PcLink chain = activePcChain();
                    if (chain == null) throw new Exception("No PC paired");
                    String body = chain.post(path, jsonBody, 30_000);
                    evalJs("window." + cbId + "&&window." + cbId + "(true," + Assets.quote(body) + ")");
                } catch (Exception e) {
                    evalJs("window." + cbId + "&&window." + cbId + "(false," + Assets.quote(e.getMessage()) + ")");
                }
            }, "pdr-post").start();
        }

        @JavascriptInterface public void saveFile(String name, String text) {
            if (!Assets.ownPage(pageHost) || name == null || text == null || !name.matches("[A-Za-z0-9._-]{1,80}\\.json")) return;
            runOnUiThread(() -> {
                try (OutputStream o = new FileOutputStream(new File(getCacheDir(), "backup.json"))) {
                    o.write(text.getBytes(StandardCharsets.UTF_8));
                } catch (Exception ignored) { return; }
                Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                try { ownScreenOnTop = true; startActivityForResult(i, SAVE_FILE); } catch (Exception e) { ownScreenOnTop = false; }
            });
        }
    }
}
