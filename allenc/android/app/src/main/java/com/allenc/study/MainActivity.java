package com.allenc.study;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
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
    private static final String TAG = "ALLEN";

    private WebView webView;
    private Db db;
    private Bridge bridge;
    private LocalServer server;

    private ValueCallback<Uri[]> chooserCallback;
    private String pickerKind = "any";
    private long lastBackPress = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.parseColor("#005AA9"));
        getWindow().setNavigationBarColor(Color.parseColor("#FFFFFF"));

        db = new Db(this);
        bridge = new Bridge(this, db);
        server = new LocalServer(this);

        try {
            server.start();
        } catch (Exception err) {
            showFatal("Could not start the local server: " + err.getMessage());
            return;
        }

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        webView.setBackgroundColor(Color.parseColor("#F2F6FA"));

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
        settings.setAllowContentAccess(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUserAgentString(settings.getUserAgentString() + " ALLEN/1.1");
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
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                if (chooserCallback != null) chooserCallback.onReceiveValue(null);
                chooserCallback = callback;
                try {
                    Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    String[] types = params != null ? params.getAcceptTypes() : null;
                    String type = types != null && types.length > 0 && types[0] != null && !types[0].isEmpty()
                            ? types[0] : "*/*";
                    intent.setType(type);
                    startActivityForResult(Intent.createChooser(intent, "Choose file"), REQ_FILE_CHOOSER);
                    return true;
                } catch (Exception err) {
                    chooserCallback = null;
                    return false;
                }
            }

            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }
        });

        FrameLayout root = new FrameLayout(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(server.baseUrl());
        }
    }

    private boolean handleUrl(String url) {
        if (url == null) return false;
        boolean local = url.startsWith("http://127.0.0.1:") || url.startsWith("http://localhost:");
        if (local) return false;
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(intent);
        } catch (Exception err) {
            Toast.makeText(this, "No app can open that link", Toast.LENGTH_SHORT).show();
        }
        return true;
    }

    private void showFatal(String message) {
        TextView view = new TextView(this);
        view.setText(message + "\n\nReinstall the app or clear its storage, then open it again.");
        view.setTextColor(Color.parseColor("#0A1E2E"));
        view.setBackgroundColor(Color.parseColor("#F2F6FA"));
        int pad = (int) (24 * getResources().getDisplayMetrics().density);
        view.setPadding(pad, pad * 2, pad, pad);
        setContentView(view);
    }

    /* ------------------------------------------------------------- pickers */

    void launchFilePicker(String kind) {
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
            Toast.makeText(this, "No file manager available", Toast.LENGTH_SHORT).show();
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);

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
            emitFile(bridge.copyPickedFile(data.getData(), pickerKind));
        }
    }

    private void emitFile(final String json) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView == null) return;
                String script = "window.__onNativeFile && window.__onNativeFile(" + org.json.JSONObject.quote(json) + ");";
                webView.evaluateJavascript(script, null);
            }
        });
    }

    /* --------------------------------------------------------------- shell */

    String serverUrl() {
        return server != null ? server.baseUrl() : "";
    }

    int serverPort() {
        return server != null ? server.port() : 0;
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        String url = webView.getUrl();
        boolean atRoot = url != null && (url.endsWith("/") || url.endsWith("index.html"));
        if (webView.canGoBack() && !atRoot) {
            webView.goBack();
            return;
        }
        long now = System.currentTimeMillis();
        if (now - lastBackPress < 2000) {
            super.onBackPressed();
            return;
        }
        lastBackPress = now;
        Toast.makeText(this, "Press back again to exit", Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        if (server != null) server.stop();
        if (webView != null) {
            webView.setVisibility(View.GONE);
            webView.destroy();
        }
        if (db != null) db.close();
        super.onDestroy();
    }
}
