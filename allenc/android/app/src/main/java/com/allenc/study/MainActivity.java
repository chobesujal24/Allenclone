package com.allenc.study;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Menu;
import android.view.MenuItem;
import android.view.ViewGroup;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;

/**
 * Thin, native shell around the AllenC web app.
 *
 * The content (subjects, chapters, lectures, admin panel) stays on your own
 * server, so this APK never needs rebuilding when you publish a lecture.
 * On first launch it asks for the server address, e.g.
 * http://192.168.1.5:3000, and remembers it.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "allenc";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "http://192.168.1.100:3000";

    private WebView web;
    private SharedPreferences prefs;
    private boolean dialogVisible = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.WHITE);

        web = new WebView(this);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        web.setBackgroundColor(Color.WHITE);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                if (url.startsWith("http://") || url.startsWith("https://") || url.startsWith("file:")) {
                    return false;
                }
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                    // nothing can handle this scheme
                }
                return true;
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode, String description, String failingUrl) {
                // only react to the main page failing, not to sub-resources
                if (failingUrl != null && view.getUrl() != null && !view.getUrl().equals(failingUrl)) {
                    return;
                }
                if (!dialogVisible) {
                    promptForServer(description);
                }
            }
        });
        web.setWebChromeClient(new WebChromeClient());

        web.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception ignored) {
                // no browser / handler installed
            }
        });

        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        String saved = prefs.getString(KEY_URL, "");
        if (saved.isEmpty()) {
            promptForServer(null);
        } else {
            web.loadUrl(saved);
        }
    }

    private void promptForServer(String error) {
        dialogVisible = true;

        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_TEXT_VARIATION_URI);
        input.setSingleLine(true);
        input.setHint(DEFAULT_URL);
        input.setText(prefs.getString(KEY_URL, DEFAULT_URL));
        input.setSelection(input.getText().length());

        StringBuilder message = new StringBuilder();
        if (error != null && !error.isEmpty()) {
            message.append("Couldn't reach the server (").append(error).append(").\n\n");
        }
        message.append("Enter the address of your AllenC server:\n\n")
                .append("• Run \"npm start\" inside the allenc folder on your computer\n")
                .append("• Use that computer's Wi-Fi address, e.g. http://192.168.1.5:3000\n")
                .append("• Phone and computer must be on the same Wi-Fi\n\n")
                .append("You can change this later from the ⋮ menu.");

        new AlertDialog.Builder(this)
                .setTitle("Connect to your app")
                .setMessage(message.toString())
                .setView(input)
                .setCancelable(false)
                .setPositiveButton("Open", (dialog, which) -> {
                    dialogVisible = false;
                    String url = input.getText().toString().trim();
                    if (url.isEmpty()) {
                        url = DEFAULT_URL;
                    }
                    if (!url.startsWith("http://") && !url.startsWith("https://")) {
                        url = "http://" + url;
                    }
                    while (url.endsWith("/")) {
                        url = url.substring(0, url.length() - 1);
                    }
                    prefs.edit().putString(KEY_URL, url).apply();
                    web.loadUrl(url);
                })
                .setNegativeButton("Cancel", (dialog, which) -> {
                    dialogVisible = false;
                    if (web.getUrl() == null) {
                        finish();
                    }
                })
                .show();
    }

    @Override
    public boolean onCreateOptionsMenu(Menu menu) {
        menu.add(0, 1, 0, "Server address");
        menu.add(0, 2, 1, "Reload");
        menu.add(0, 3, 2, "Open admin panel");
        return true;
    }

    @Override
    public boolean onOptionsItemSelected(MenuItem item) {
        int id = item.getItemId();
        if (id == 1) {
            promptForServer(null);
            return true;
        }
        if (id == 2) {
            web.reload();
            return true;
        }
        if (id == 3) {
            String base = prefs.getString(KEY_URL, "");
            if (base.isEmpty()) {
                promptForServer(null);
            } else {
                web.loadUrl(base + "/admin");
            }
            return true;
        }
        return super.onOptionsItemSelected(item);
    }

    @Override
    public void onBackPressed() {
        if (web != null && web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        if (web != null) {
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }
}
