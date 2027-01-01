package com.allenc.study;

import android.app.Activity;
import android.os.Build;
import android.view.WindowInsetsController;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.view.ViewGroup;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

/**
 * Standalone ALLEN app: the whole study app + admin panel is bundled in assets,
 * served by a local-only HTTP server and backed by an on-device SQLite database.
 * No computer, no network and no server required.
 */
public class MainActivity extends Activity {

    private static final int REQ_PICK_FILE = 4701;
    private static final int REQ_FILE_CHOOSER = 4702;
    private static final int REQ_SAVE_BACKUP = 4703;
    private static final int REQ_APP_PERM = 4704;
    private static final int REQ_WEB_PERM = 4705;
    private static final int REQ_GEO_PERM = 4706;
    private static final String TAG = "ALLEN";
    private static final String KEY_ROUTE = "allen.route";
    private final ExecutorService copies = Executors.newSingleThreadExecutor();
    private final ExecutorService httpPool = Executors.newFixedThreadPool(4);
    private FrameLayout root;
    private View fullscreen;
    private WebChromeClient.CustomViewCallback fullscreenCallback;

    private WebView webView;
    private Db db;
    private Bridge bridge;
    private LocalServer server;

    private ValueCallback<Uri[]> chooserCallback;
    private android.webkit.PermissionRequest pendingWebPerm;
    private android.webkit.GeolocationPermissions.Callback pendingGeoCallback;
    private String pendingGeoOrigin;
    private String pendingPermKind = "";
    private String pickerKind = "any";
    private volatile boolean closing;
    private final java.util.concurrent.atomic.AtomicLong chromeSeq = new java.util.concurrent.atomic.AtomicLong();
    private final java.util.concurrent.atomic.AtomicLong chromeCommitted = new java.util.concurrent.atomic.AtomicLong();
    /** Immutable snapshot of the native chrome, swapped atomically so a commit never sees a
     *  half-applied update (e.g. the new theme but the previous page's status-bar colour). */
    private static final class ChromeState {
        final boolean light;
        final boolean surface;
        final Integer top;
        ChromeState(boolean light, boolean surface, Integer top) {
            this.light = light;
            this.surface = surface;
            this.top = top;
        }
    }
    private final java.util.concurrent.atomic.AtomicReference<ChromeState> chromeState =
            new java.util.concurrent.atomic.AtomicReference<>(new ChromeState(false, false, null));
    private java.io.File pendingDocument;
    private long lastBackPress = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        pickFastestDisplayMode();
        getWindow().setStatusBarColor(Color.TRANSPARENT);
        getWindow().setNavigationBarColor(Color.TRANSPARENT);
        if (Build.VERSION.SDK_INT >= 29) getWindow().setNavigationBarContrastEnforced(false);

        db = new Db(this);
        bridge = new Bridge(this, db);
        server = new LocalServer(this, db);

        final String route = savedInstanceState == null ? "" : savedInstanceState.getString(KEY_ROUTE, "");
        if (savedInstanceState != null) pickerKind = savedInstanceState.getString("pickerKind", "any");
        // DB opening/upgrades and socket binding can involve disk or network
        // I/O. Serialize startup with imports and shutdown, not the UI thread.
        copies.execute(() -> {
            try {
                server.start();
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) createWebView(route);
                });
            } catch (Exception err) {
                runOnUiThread(() -> {
                    if (!isFinishing() && !isDestroyed()) showFatal("Could not start the local server: " + err.getMessage());
                });
            }
        });
    }

    private void createWebView(String route) {
        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setSaveEnabled(false);
        webView.setBackgroundColor(Color.parseColor("#0F0F0F"));
        // The page looks after its own edges: no rubber-band stretch when it is pulled past
        // the top (Android 12+), and no native scrollbar drawn over its right edge.
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(false);
        settings.setBuiltInZoomControls(false);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setGeolocationEnabled(true);
        settings.setUserAgentString(settings.getUserAgentString() + " ALLEN/1.7.11");
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        }

        webView.addJavascriptInterface(bridge, "AllenNative");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleUrl(url);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                Log.d(TAG, "loaded " + url);
            }

            @Override
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                Log.e(TAG, "web error " + errorCode + " " + description + " " + failingUrl);
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View video, CustomViewCallback callback) {
                if (fullscreen != null || root == null) { callback.onCustomViewHidden(); return; }
                fullscreen = video;
                fullscreenCallback = callback;
                root.addView(video, new FrameLayout.LayoutParams(-1, -1));
            }

            @Override
            public void onHideCustomView() { leaveFullscreen(); }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (chooserCallback != null) chooserCallback.onReceiveValue(null);
                chooserCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    // Offer every accepted type, not just the first (phone photos are JPEG).
                    java.util.List<String> types = new java.util.ArrayList<>();
                    if (params != null && params.getAcceptTypes() != null) {
                        for (String entry : params.getAcceptTypes()) {
                            for (String part : entry.split(",")) {
                                if (part.trim().contains("/")) types.add(part.trim());
                            }
                        }
                    }
                    boolean images = !types.isEmpty();
                    for (String mime : types) images &= mime.startsWith("image/");
                    intent.setType(images ? "image/*" : types.size() == 1 ? types.get(0) : "*/*");
                    if (types.size() > 1) intent.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
                    startActivityForResult(Intent.createChooser(intent, "Choose file"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception err) {
                    chooserCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(final android.webkit.PermissionRequest request) {
                if (request == null || !isTrustedOrigin(request.getOrigin())) {
                    if (request != null) request.deny();
                    return;
                }
                java.util.List<String> needed = new java.util.ArrayList<>();
                for (String res : request.getResources()) {
                    if (android.webkit.PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                            && checkSelfPermission(android.Manifest.permission.RECORD_AUDIO) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        needed.add(android.Manifest.permission.RECORD_AUDIO);
                    } else if (android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)
                            && checkSelfPermission(android.Manifest.permission.CAMERA) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
                        needed.add(android.Manifest.permission.CAMERA);
                    }
                }
                if (needed.isEmpty()) {
                    request.grant(request.getResources());
                } else {
                    if (pendingWebPerm != null) pendingWebPerm.deny();
                    pendingWebPerm = request;
                    requestPermissions(needed.toArray(new String[0]), REQ_WEB_PERM);
                }
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(final String origin,
                                                           final android.webkit.GeolocationPermissions.Callback callback) {
                if (origin == null || callback == null || !isTrustedOrigin(Uri.parse(origin))) {
                    if (callback != null) callback.invoke(origin, false, false);
                    return;
                }
                if (checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
                    callback.invoke(origin, true, false);
                } else {
                    pendingGeoOrigin = origin;
                    pendingGeoCallback = callback;
                    requestPermissions(new String[] { android.Manifest.permission.ACCESS_COARSE_LOCATION }, REQ_GEO_PERM);
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }
        });

        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(15, 15, 15));
        // Paint behind the system bars, but keep the page and bottom controls
        // out of cutouts, navigation gestures and the on-screen keyboard.
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets safe = insets.getInsets(android.view.WindowInsets.Type.systemBars()
                        | android.view.WindowInsets.Type.displayCutout() | android.view.WindowInsets.Type.ime());
                v.setPadding(safe.left, safe.top, safe.right, safe.bottom);
                return android.view.WindowInsets.CONSUMED;
            }
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        root.requestApplyInsets();
        // Restore only a vetted relative route. WebView history includes an old
        // host:port and is not valid after process death or a bind collision.
        webView.loadUrl(server.baseUrl() + safeRoute(route));
    }

    private String safeRoute(String route) {
        if (route == null || route.length() > 2048) return "";
        if (route.matches("(?:admin(?:[.]html)?/?|index[.]html)?(?:[?][^#]*)?(?:#.*)?")) return route;
        return "";
    }

    private void leaveFullscreen() {
        if (fullscreen == null) return;
        root.removeView(fullscreen);
        fullscreen = null;
        WebChromeClient.CustomViewCallback cb = fullscreenCallback;
        fullscreenCallback = null;
        if (cb != null) cb.onCustomViewHidden();
    }

    private void commitChrome() {
        if (webView == null || isFinishing() || isDestroyed() || root == null) return;
        ChromeState state = chromeState.get();
        boolean light = state.light;
        boolean surface = state.surface;
        Integer top = state.top;
        int page = light ? (surface ? Color.WHITE : Color.rgb(246, 247, 249))
                : (surface ? Color.rgb(33, 33, 33) : Color.rgb(15, 15, 15));
        webView.setBackgroundColor(page);
        if (top != null) {
            // Only the two ends show around the WebView: solid at the top, page colour below.
            root.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                    new int[] {top, top, top, page, page}));
        } else {
            root.setBackgroundColor(page);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            int mask = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            if (controller != null) controller.setSystemBarsAppearance(light ? mask : 0, mask);
        } else {
            View decor = getWindow().getDecorView();
            int mask = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) mask |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            decor.setSystemUiVisibility((decor.getSystemUiVisibility() & ~mask) | (light ? mask : 0));
        }
    }

    private void scheduleChromePaint() {
        final long seq = chromeSeq.incrementAndGet();
        runOnUiThread(() -> {
            if (webView == null || isFinishing() || isDestroyed() || root == null) return;
            if (Build.VERSION.SDK_INT >= 23) {
                // Wait for Chromium to commit the newly rendered screen so the native status-bar
                // strip never flashes blue ahead of Allie's screen. Only the newest request paints.
                webView.postVisualStateCallback(seq, new WebView.VisualStateCallback() {
                    @Override
                    public void onComplete(long requestId) {
                        commitChromeFor(requestId);
                    }
                });
                // Safety net: a hidden or detached WebView never reports the frame, and the bars
                // must not keep a stale colour once it is shown again.
                root.postDelayed(() -> commitChromeFor(seq), 400);
            } else {
                commitChromeFor(seq);
            }
        });
    }

    /** Applies the coalesced chrome state once, and only for the newest request. */
    private void commitChromeFor(long seq) {
        if (seq != chromeSeq.get() || webView == null || isFinishing() || isDestroyed() || root == null) return;
        if (chromeCommitted.getAndSet(seq) == seq) return;
        commitChrome();
    }

    /** Theme, surface and status-bar colour in one atomic update with a single paint request. */
    void applyChromeState(boolean light, boolean surface, String topHex) {
        chromeState.set(new ChromeState(light, surface, parseColor(topHex)));
        scheduleChromePaint();
    }

    void applyChrome(boolean light, boolean surface) {
        chromeState.set(new ChromeState(light, surface, null));
        scheduleChromePaint();
    }

    /** Tints the strip behind the status bar; the strip behind the navigation bar keeps the page colour. */
    void applyTopColor(String hex) {
        final Integer top = parseColor(hex);
        if (top == null) return;
        ChromeState current;
        do {
            current = chromeState.get();
        } while (!chromeState.compareAndSet(current, new ChromeState(current.light, current.surface, top)));
        scheduleChromePaint();
    }

    private static Integer parseColor(String hex) {
        if (hex == null || hex.isEmpty()) return null;
        try {
            return Color.parseColor(hex);
        } catch (IllegalArgumentException | StringIndexOutOfBoundsException err) {
            return null;
        }
    }

    private boolean handleUrl(String url) {
        if (url == null) return true;
        if (url.startsWith(server.baseUrl())) {
            String route = url.substring(server.baseUrl().length());
            if (safeRoute(route).equals(route)) return false;
        }
        String scheme = Uri.parse(url).getScheme();
        if ("tel".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_DIAL, Uri.parse(url)));
            } catch (Exception err) {
                Toast.makeText(this, "No phone app available", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        if (!"https".equals(scheme) && !"http".equals(scheme) && !"mailto".equals(scheme)) return true;
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception err) {
            Toast.makeText(this, "No app can open that link", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private void showFatal(String message) {
        TextView view = new TextView(this);
        view.setText(message + "\n\nClose the app and try again. Your study data is saved.");
        view.setTextColor(Color.parseColor("#0A1E2E"));
        view.setBackgroundColor(Color.parseColor("#F2F6FA"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        view.setPadding(pad, pad * 2, pad, pad);
        setContentView(view);
    }

    /* ------------------------------------------------------------- pickers */

    // Keep the private backup and let the owner also save a user-accessible
    // copy through Android's document provider, without storage permissions.
    void offerBackupCopy() { offerDocument(db.backupFile()); }

    void offerDocument(java.io.File file) {
        if (closing || isFinishing() || isDestroyed()) return;
        pendingDocument = file;
        Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType("application/json")
                .putExtra(Intent.EXTRA_TITLE, file.getName());
        try {
            startActivityForResult(save, REQ_SAVE_BACKUP);
        } catch (android.content.ActivityNotFoundException noProvider) {
            bridge.toast("Saved in the app files directory.");
        }
    }

    private void copyDocument(java.io.File file, Uri location) {
        try (java.io.InputStream in = new java.io.FileInputStream(file);
             java.io.OutputStream out = getContentResolver().openOutputStream(location, "w")) {
            if (out == null) throw new java.io.IOException("Cannot open destination");
            byte[] buffer = new byte[32768];
            int length;
            while ((length = in.read(buffer)) != -1) out.write(buffer, 0, length);
        } catch (Exception error) {
            bridge.toast("Could not save the file there. The private copy is still saved.");
            return;
        }
        bridge.toast("File saved.");
    }

    void launchFilePicker(String kind) {
        if (webView == null || isFinishing() || isDestroyed()) return;
        pickerKind = kind == null ? "any" : kind;
        Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        if ("video".equals(pickerKind)) intent.setType("video/*");
        else if ("pdf".equals(pickerKind)) intent.setType("application/pdf");
        else if ("image".equals(pickerKind)) intent.setType("image/*");
        else intent.setType("*/*");
        try {
            startActivityForResult(Intent.createChooser(intent, "Choose a file"), REQ_PICK_FILE);
        } catch (Exception err) {
            emitFile(Bridge.error("No file manager available."));
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

        if (requestCode == REQ_SAVE_BACKUP) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                final Uri destination = data.getData();
                final java.io.File file = pendingDocument != null ? pendingDocument : db.backupFile();
                copies.execute(() -> copyDocument(file, destination));
            }
            return;
        }
        if (requestCode == REQ_FILE_CHOOSER) {
            Uri[] result = null;
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                result = new Uri[] { data.getData() };
            }
            if (chooserCallback != null) {
                chooserCallback.onReceiveValue(result);
                chooserCallback = null;
            }
            return;
        }

        if (requestCode == REQ_PICK_FILE) {
            if (resultCode != RESULT_OK || data == null || data.getData() == null) {
                emitFile("{\"error\":\"No file selected.\"}");
                return;
            }
            // Copying a large video can take seconds: do it off the UI thread.
            final Uri pickedUri = data.getData();
            final String kind = pickerKind;
            copies.execute(() -> emitFile(bridge.copyPickedFile(pickedUri, kind)));
        }
    }

    private boolean isTrustedOrigin(Uri origin) {
        if (origin == null || server == null) return false;
        return "http".equals(origin.getScheme()) && "127.0.0.1".equals(origin.getHost())
                && origin.getPort() == server.port();
    }

    void requestAppPermission(String kind) {
        if (webView == null || isFinishing() || isDestroyed()) return;
        String perm = null;
        if ("notification".equals(kind)) {
            if (Build.VERSION.SDK_INT < 33) { emitPermission(kind, true); return; }
            perm = "android.permission.POST_NOTIFICATIONS";
        } else if ("location".equals(kind)) {
            perm = android.Manifest.permission.ACCESS_COARSE_LOCATION;
        } else if ("camera".equals(kind)) {
            perm = android.Manifest.permission.CAMERA;
        } else if ("microphone".equals(kind)) {
            perm = android.Manifest.permission.RECORD_AUDIO;
        }
        if (perm == null) { emitPermission(kind, false); return; }
        if (checkSelfPermission(perm) == android.content.pm.PackageManager.PERMISSION_GRANTED) {
            emitPermission(kind, true);
            return;
        }
        pendingPermKind = kind;
        requestPermissions(new String[] { perm }, REQ_APP_PERM);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        boolean allGranted = grantResults != null && grantResults.length > 0;
        if (allGranted) {
            for (int r : grantResults) {
                if (r != android.content.pm.PackageManager.PERMISSION_GRANTED) { allGranted = false; break; }
            }
        }
        if (requestCode == REQ_APP_PERM) {
            String kind = pendingPermKind;
            pendingPermKind = "";
            emitPermission(kind, allGranted);
        } else if (requestCode == REQ_WEB_PERM && pendingWebPerm != null) {
            android.webkit.PermissionRequest req = pendingWebPerm;
            pendingWebPerm = null;
            if (allGranted) req.grant(req.getResources());
            else req.deny();
        } else if (requestCode == REQ_GEO_PERM && pendingGeoCallback != null) {
            android.webkit.GeolocationPermissions.Callback cb = pendingGeoCallback;
            String orig = pendingGeoOrigin;
            pendingGeoCallback = null;
            pendingGeoOrigin = null;
            cb.invoke(orig, allGranted, false);
        }
    }

    private void emitPermission(final String kind, final boolean granted) {
        runOnUiThread(() -> {
            if (webView == null || isFinishing() || isDestroyed()) return;
            try {
                org.json.JSONObject out = new org.json.JSONObject();
                out.put("kind", kind == null ? "" : kind);
                out.put("granted", granted);
                webView.evaluateJavascript("window.__onNativePermission && window.__onNativePermission(" + org.json.JSONObject.quote(out.toString()) + ");", null);
            } catch (Exception ignored) { }
        });
    }

    private void emitFile(final String json) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null || isFinishing() || isDestroyed()) return;
                String script = "window.__onNativeFile && window.__onNativeFile(" + org.json.JSONObject.quote(json) + ");";
                webView.evaluateJavascript(script, null);
            }
        });
    }

    /* --------------------------------------------------------------- shell */

    String serverUrl() {
        return server != null ? server.baseUrl() : "";
    }

    boolean importCancelled() { return closing; }

    /** The page's view, for haptic feedback. Null until the page has been created. */
    WebView webView() {
        return webView;
    }

    /** Dedicated worker pool for ALLEN HTTP requests so slow calls never block startup or file copies. */
    void runHttp(Runnable task) {
        if (!closing && !httpPool.isShutdown()) httpPool.execute(task);
    }

    /** Posts a JavaScript callback safely on the UI thread. Null until the page exists. */
    void postToPage(String script) {
        if (isFinishing() || isDestroyed() || closing) return;
        runOnUiThread(() -> {
            if (webView != null && !closing) webView.evaluateJavascript(script, null);
        });
    }

    /** Requests the highest refresh rate this panel offers at its current resolution (120 fps where available). */
    private void pickFastestDisplayMode() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            Display display = getWindowManager().getDefaultDisplay();
            if (display == null) return;
            Display.Mode current = display.getMode();
            Display.Mode best = current;
            for (Display.Mode mode : display.getSupportedModes()) {
                if (mode.getPhysicalWidth() == current.getPhysicalWidth()
                        && mode.getPhysicalHeight() == current.getPhysicalHeight()
                        && mode.getRefreshRate() > best.getRefreshRate() + 0.5f) {
                    best = mode;
                }
            }
            if (best.getModeId() != current.getModeId()) {
                WindowManager.LayoutParams attrs = getWindow().getAttributes();
                attrs.preferredDisplayModeId = best.getModeId();
                getWindow().setAttributes(attrs);
            }
        } catch (Exception ignored) { }
    }

    int serverPort() {
        return server != null ? server.port() : 0;
    }

    @Override
    public void onBackPressed() {
        if (fullscreen != null) { leaveFullscreen(); return; }
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        // Close an open story or sheet before navigating away from its page.
        webView.evaluateJavascript("(function(){var button=document.querySelector('.story:not(.bye) [data-story=close], dialog[open] [data-action=close], [data-close-sheet]');if(!button)return false;button.click();return true;})()",
                result -> { if (!"true".equals(result) && webView != null && !closing) navigateBack(); });
    }

    private void navigateBack() {
        String url = webView.getUrl();
        boolean atRoot = url != null && (url.equals(server.baseUrl()) || url.endsWith("index.html") || url.endsWith("#/home"));
        if (webView.canGoBack() && !atRoot) {
            webView.goBack();
            return;
        }
        if (!atRoot) { webView.loadUrl(server.baseUrl()); return; }
        long now = System.currentTimeMillis();
        if (now - lastBackPress < 2000) {
            super.onBackPressed();
            return;
        }
        lastBackPress = now;
        Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onPause() {
        if (webView != null) webView.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            String url = webView.getUrl();
            if (url != null && url.startsWith(server.baseUrl())) {
                outState.putString(KEY_ROUTE, safeRoute(url.substring(server.baseUrl().length())));
            }
            outState.putString("pickerKind", pickerKind);
        }
    }

    @Override
    protected void onDestroy() {
        closing = true;
        if (chooserCallback != null) chooserCallback.onReceiveValue(null);
        chooserCallback = null;
        leaveFullscreen();

        if (webView != null) {
            webView.setVisibility(View.GONE);
            webView.stopLoading();
            webView.removeJavascriptInterface("AllenNative");
            if (root != null) root.removeView(webView);
            webView.destroy();
            webView = null;
            root = null;
        }
        copies.execute(() -> {
            if (server != null) server.stop();
            if (db != null) db.close();
        });
        httpPool.shutdownNow();
        copies.shutdown();
        super.onDestroy();
    }
}
