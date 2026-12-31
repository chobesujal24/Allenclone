package com.allenc.study;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.webkit.JavascriptInterface;

import java.net.HttpURLConnection;
import java.net.URL;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

/**
 * The JavaScript side of the app talks to SQLite, the file system and Android
 * features through this object (window.AllenNative).
 */
final class Bridge {

    private static final int PBKDF2_ITERATIONS = 120000;

    private final MainActivity activity;
    private final Db db;

    Bridge(MainActivity activity, Db db) {
        this.activity = activity;
        this.db = db;
    }

    /* ------------------------------------------------------------- basics */

    @JavascriptInterface
    public String isNative() {
        return "1";
    }

    @JavascriptInterface
    public String appInfo() {
        JSONObject out = new JSONObject();
        try {
            Context context = activity.getApplicationContext();
            out.put("versionName", context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0).versionName);
            out.put("versionCode", context.getPackageManager()
                    .getPackageInfo(context.getPackageName(), 0).versionCode);
            out.put("android", Build.VERSION.RELEASE);
            out.put("sdk", Build.VERSION.SDK_INT);
            out.put("device", Build.MANUFACTURER + " " + Build.MODEL);
            out.put("port", activity != null && activity.serverPort() > 0 ? activity.serverPort() : 0);
        } catch (Exception err) {
            return error(err);
        }
        return out.toString();
    }

    @JavascriptInterface
    public String dbInfo() {
        return db.info();
    }

    @JavascriptInterface
    public String exportBackup() {
        String result = db.exportJson();
        try {
            if (new JSONObject(result).optBoolean("ok")) activity.runOnUiThread(activity::offerBackupCopy);
        } catch (Exception error) { return error(error); }
        return result;
    }

    @JavascriptInterface
    public String sqlQuery(String sql, String argsJson) {
        if (sql == null) return "{\"error\":\"Empty query\"}";
        return db.query(sql, argsJson);
    }

    @JavascriptInterface
    public String sqlExec(String sql, String argsJson) {
        if (sql == null) return "{\"error\":\"Empty statement\"}";
        if (isReadOnly(sql)) return "{\"error\":\"Use sqlQuery for reads\"}";
        return db.exec(sql, argsJson);
    }

    @JavascriptInterface
    public String sqlBatch(String statementsJson) {
        return db.batch(statementsJson);
    }

    private static boolean isReadOnly(String sql) {
        String head = sql.trim().toLowerCase(Locale.US);
        return head.startsWith("select") || head.startsWith("pragma");
    }

    /* ----------------------------------------------------------- passwords */

    @JavascriptInterface
    public String hasAdminPassword() {
        try {
            JSONObject wrapped = new JSONObject(db.query("SELECT COUNT(*) AS n FROM admin", "[]"));
            JSONArray rows = wrapped.optJSONArray("rows");
            long count = rows != null && rows.length() > 0 ? rows.getJSONObject(0).optLong("n") : 0;
            return count > 0 ? "1" : "0";
        } catch (Exception err) {
            return "0";
        }
    }

    @JavascriptInterface
    public String checkAdminPassword(String password) {
        try {
            JSONObject wrapped = new JSONObject(db.query("SELECT salt, hash, iterations FROM admin WHERE id = 1", "[]"));
            JSONArray rows = wrapped.optJSONArray("rows");
            if (rows == null || rows.length() == 0) return "0";
            JSONObject row = rows.getJSONObject(0);
            String salt = row.optString("salt", "");
            String expected = row.optString("hash", "");
            int iterations = row.optInt("iterations", PBKDF2_ITERATIONS);
            String actual = pbkdf2(password == null ? "" : password, hexToBytes(salt), iterations);
            return MessageDigest.isEqual(actual.getBytes("UTF-8"), expected.getBytes("UTF-8")) ? "1" : "0";
        } catch (Exception err) {
            return "0";
        }
    }

    @JavascriptInterface
    public String setAdminPassword(String password) {
        try {
            if (password == null || password.length() < 6) {
                return error("Use at least 6 characters");
            }
            byte[] salt = new byte[16];
            new SecureRandom().nextBytes(salt);
            String hash = pbkdf2(password, salt, PBKDF2_ITERATIONS);
            String stamp = nowIso();
            JSONArray args = new JSONArray()
                    .put(bytesToHex(salt))
                    .put(hash)
                    .put(PBKDF2_ITERATIONS)
                    .put(1)
                    .put(stamp);
            String result = db.exec(
                    "INSERT OR REPLACE INTO admin (id, salt, hash, iterations, must_change, updated_at) "
                            + "VALUES (1, ?, ?, ?, ?, ?)",
                    args.toString());
            JSONObject parsed = new JSONObject(result);
            if (parsed.has("error")) return result;
            return "{\"ok\":true}";
        } catch (Exception err) {
            return error(err);
        }
    }

    /** Hash for the optional admin PIN. The caller keeps the salt next to the result. */
    @JavascriptInterface
    public String hashSecret(String secret, String saltHex) {
        try {
            if (secret == null || secret.isEmpty() || saltHex == null || saltHex.length() < 16) return "";
            return pbkdf2(secret, hexToBytes(saltHex), PBKDF2_ITERATIONS);
        } catch (Exception err) {
            return "";
        }
    }

    private static String pbkdf2(String password, byte[] salt, int iterations) throws Exception {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, iterations, 256);
        SecretKeyFactory factory = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256");
        byte[] key = factory.generateSecret(spec).getEncoded();
        spec.clearPassword();
        return bytesToHex(key);
    }

    private static String bytesToHex(byte[] bytes) {
        StringBuilder sb = new StringBuilder(bytes.length * 2);
        for (byte b : bytes) sb.append(String.format(Locale.US, "%02x", b));
        return sb.toString();
    }

    private static byte[] hexToBytes(String hex) {
        if (hex == null) hex = "";
        int len = hex.length() / 2;
        byte[] out = new byte[len];
        for (int i = 0; i < len; i++) {
            out[i] = (byte) Integer.parseInt(hex.substring(i * 2, i * 2 + 2), 16);
        }
        return out;
    }

    /* ------------------------------------------------------------- uploads */

    /** dataUrl: data:image/png;base64,AAAA → /uploads/<file> */
    @JavascriptInterface
    public String saveUpload(String filename, String dataUrl) {
        try {
            if (dataUrl == null) return error("Unsupported file.");
            int comma = dataUrl.indexOf(',');
            if (comma == -1 || !dataUrl.substring(0, comma).contains("base64")) {
                return error("Unsupported file.");
            }
            String meta = dataUrl.substring(5, comma); // strip "data:"
            String mime = meta.split(";")[0].toLowerCase(Locale.US);
            String ext = extensionFor(mime);
            if (ext == null) return error("Only PNG, JPG, WEBP, GIF or PDF files are supported.");
            byte[] bytes = Base64.decode(dataUrl.substring(comma + 1), Base64.DEFAULT);
            if (bytes.length == 0) return error("That file looks empty.");
            if (bytes.length > 24 * 1024 * 1024) return error("Keep uploads under 24 MB.");

            File dir = new File(activity.getFilesDir(), "uploads");
            if (!dir.exists()) dir.mkdirs();
            String name = System.currentTimeMillis() + "-" + Integer.toHexString(new SecureRandom().nextInt(0xFFFF)) + ext;
            File target = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(target)) {
                out.write(bytes);
            }
            JSONObject result = new JSONObject();
            result.put("ok", true);
            result.put("url", "/uploads/" + name);
            result.put("size", bytes.length);
            return result.toString();
        } catch (Exception err) {
            return error(err);
        }
    }

    /**
     * Stores a file under a name the account already uses, so a picture added on one phone keeps
     * its /uploads/ address on the next. Large files arrive in several base64 pieces; the file only
     * appears once the last piece is in.
     */
    @JavascriptInterface
    public String writeUpload(String name, String base64, boolean first, boolean last) {
        try {
            if (name == null || !name.matches("[A-Za-z0-9_-]+([.][A-Za-z0-9_-]+)+") || extensionFromName(name) == null) {
                return error("That file type is not supported.");
            }
            File dir = new File(activity.getFilesDir(), "uploads").getCanonicalFile();
            if (!dir.exists()) dir.mkdirs();
            File partial = new File(dir, name + ".part");
            byte[] bytes = Base64.decode(base64 == null ? "" : base64, Base64.DEFAULT);
            if ((first ? 0 : partial.length()) + bytes.length > 64L * 1024 * 1024) {
                partial.delete();
                return error("That file is too large.");
            }
            try (FileOutputStream out = new FileOutputStream(partial, !first)) {
                out.write(bytes);
            }
            if (last && !partial.renameTo(new File(dir, name))) return error("Could not save that file.");
            return "{\"ok\":true}";
        } catch (Exception err) {
            return error(err);
        }
    }

    /** Writes a text file and lets the user choose where to keep it. */
    @JavascriptInterface
    public String saveDocument(String filename, String text) {
        try {
            String name = filename == null ? "" : filename.replaceAll("[^A-Za-z0-9._-]", "-");
            if (name.isEmpty()) name = "allenclone.json";
            File dir = new File(activity.getFilesDir(), "exports");
            if (!dir.exists()) dir.mkdirs();
            final File target = new File(dir, name);
            try (FileOutputStream out = new FileOutputStream(target)) {
                out.write((text == null ? "" : text).getBytes("UTF-8"));
            }
            activity.runOnUiThread(() -> activity.offerDocument(target));
            return new JSONObject().put("ok", true).put("path", target.getAbsolutePath()).toString();
        } catch (Exception err) {
            return error(err);
        }
    }

    /** Every file this app copied into its private uploads folder, newest first. */
    @JavascriptInterface
    public String listUploads() {
        try {
            JSONArray files = new JSONArray();
            File[] found = new File(activity.getFilesDir(), "uploads").listFiles(File::isFile);
            if (found != null) {
                java.util.Arrays.sort(found, (a, b) -> Long.compare(b.lastModified(), a.lastModified()));
                for (File file : found) {
                    if (file.getName().endsWith(".part")) continue;
                    files.put(new JSONObject().put("name", file.getName()).put("size", file.length())
                            .put("createdAt", iso(new Date(file.lastModified()))));
                }
            }
            return new JSONObject().put("files", files).toString();
        } catch (Exception err) {
            return error(err);
        }
    }

    /** namesJson: ["1712-ab.png"]. Only plain names inside the uploads folder are accepted. */
    @JavascriptInterface
    public String deleteUploads(String namesJson) {
        try {
            JSONArray names = new JSONArray(namesJson == null ? "[]" : namesJson);
            File dir = new File(activity.getFilesDir(), "uploads").getCanonicalFile();
            for (int i = 0; i < names.length(); i++) {
                File target = new File(dir, names.getString(i)).getCanonicalFile();
                if (!dir.equals(target.getParentFile())) return error("That file is not in the uploads folder.");
                if (target.isFile() && !target.delete()) return error("Could not delete " + target.getName() + ".");
            }
            return "{\"ok\":true}";
        } catch (Exception err) {
            return error(err);
        }
    }

    /** Called by MainActivity after the user picks a file from storage. */
    String copyPickedFile(Uri uri, String kind) {
        File partial = null;
        try {
            if (uri == null) return error("No file selected.");
            String displayName = uri.getLastPathSegment() == null ? "file" : uri.getLastPathSegment();
            String ext = extensionFromName(displayName);
            if (ext == null) {
                String type = activity.getContentResolver().getType(uri);
                ext = extensionFor(type == null ? "" : type.toLowerCase(Locale.US));
            }
            if (ext == null) ext = "video".equals(kind) ? ".mp4" : ".bin";

            File dir = new File(activity.getFilesDir(), "uploads");
            if (!dir.exists()) dir.mkdirs();
            String name = System.currentTimeMillis() + "-" + Integer.toHexString(new SecureRandom().nextInt(0xFFFF)) + ext;
            File target = new File(dir, name);
            partial = new File(dir, name + ".part");
            long total = 0;
            try (InputStream in = activity.getContentResolver().openInputStream(uri);
                 FileOutputStream out = new FileOutputStream(partial)) {
                if (in == null) return error("Could not read that file.");
                byte[] buffer = new byte[64 * 1024];
                int read;
                while ((read = in.read(buffer)) != -1) {
                    if (activity.importCancelled() || Thread.currentThread().isInterrupted()) return error("File import interrupted.");
                    out.write(buffer, 0, read);
                    total += read;
                }
            }
            if (total == 0 || !partial.renameTo(target)) return error("Could not save the selected file.");
            JSONObject result = new JSONObject();
            result.put("ok", true);
            result.put("url", "/uploads/" + name);
            result.put("size", total);
            result.put("name", displayName);
            result.put("kind", kind == null ? "" : kind);
            return result.toString();
        } catch (Exception err) {
            return error(err);
        } finally {
            if (partial != null && partial.exists()) partial.delete();
        }
    }

    private static String extensionFor(String mime) {
        if (mime == null) return null;
        switch (mime) {
            case "image/png": return ".png";
            case "image/jpeg":
            case "image/jpg": return ".jpg";
            case "image/webp": return ".webp";
            case "image/gif": return ".gif";
            case "application/pdf": return ".pdf";
            case "video/mp4": return ".mp4";
            case "video/webm": return ".webm";
            case "audio/mpeg": return ".mp3";
            case "audio/mp4": return ".m4a";
            default: return null;
        }
    }

    private static String extensionFromName(String name) {
        if (name == null) return null;
        int dot = name.lastIndexOf('.');
        if (dot == -1 || dot == name.length() - 1) return null;
        String ext = name.substring(dot).toLowerCase(Locale.US);
        String[] allowed = {".png", ".jpg", ".jpeg", ".webp", ".gif", ".pdf", ".mp4", ".webm", ".m4v", ".mov", ".mp3", ".m4a"};
        for (String ok : allowed) if (ok.equals(ext)) return ".jpeg".equals(ext) ? ".jpg" : ext;
        return null;
    }

    /* -------------------------------------------------------------- picker */

    @JavascriptInterface
    public String pickFile(String kind) {
        activity.runOnUiThread(() -> activity.launchFilePicker(kind == null ? "any" : kind));
        return "1";
    }

    @JavascriptInterface
    public String requestPermission(String kind) {
        activity.runOnUiThread(() -> activity.requestAppPermission(kind == null ? "" : kind));
        return "1";
    }

    /* --------------------------------------------------------------- misc */

    @JavascriptInterface
    public void openExternal(String url) {
        try {
            if (url == null || (!url.startsWith("http://") && !url.startsWith("https://"))) return;
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity.startActivity(intent);
        } catch (Exception ignored) {
            /* no browser installed */
        }
    }

    @JavascriptInterface
    public void toast(final String message) {
        activity.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                android.widget.Toast.makeText(activity, message == null ? "" : message,
                        android.widget.Toast.LENGTH_SHORT).show();
            }
        });
    }

    @JavascriptInterface
    public void setChrome(boolean light, boolean surface) {
        activity.applyChrome(light, surface);
    }

    /** Theme, page surface and status-bar colour together ("" = no tint), applied atomically. */
    @JavascriptInterface
    public void setChromeState(boolean light, boolean surface, String topHex) {
        activity.applyChromeState(light, surface, topHex);
    }

    /** Colour behind the status bar only. setChrome() resets it. */
    @JavascriptInterface
    public void setTopColor(String hex) {
        activity.applyTopColor(hex);
    }

    /**
     * A short tick from the page: "threshold" when a pull to refresh passes its release
     * point, "tick" for a tab, "confirm" when the refresh starts. The view's own haptic
     * switch is ignored; the system-wide touch feedback setting still decides.
     */
    @JavascriptInterface
    public void haptic(String kind) {
        if (activity == null) return;
        final int effect;
        if ("confirm".equals(kind)) {
            effect = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? HapticFeedbackConstants.CONFIRM
                    : HapticFeedbackConstants.VIRTUAL_KEY;
        } else {
            effect = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                    ? HapticFeedbackConstants.GESTURE_THRESHOLD_ACTIVATE
                    : HapticFeedbackConstants.CLOCK_TICK;
        }
        activity.runOnUiThread(() -> {
            View webView = activity.webView();
            if (webView != null) {
                webView.performHapticFeedback(effect, HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING);
            }
        });
    }

    /* ------------------------------------------- optional ALLEN HTTP bridge */

    /**
     * CORS-free HTTPS request bridge using pure HttpURLConnection on a background thread.
     * Strictly allowlists only https://api.allen-live.in and https://allen.in.
     * Resolves asynchronously via window.__onAllenHttp(reqId, resultJson).
     */
    @JavascriptInterface
    public String allenRequest(final String reqId, final String method, final String url,
                               final String headersJson, final String body) {
        if (!allenAllowed(url)) {
            return "{\"error\":\"Only https://api.allen-live.in and https://allen.in can be called.\"}";
        }
        final String rawVerb = method == null || method.trim().isEmpty()
                ? "GET" : method.trim().toUpperCase(Locale.ROOT);
        final String verb = ("GET".equals(rawVerb) || "POST".equals(rawVerb) || "PUT".equals(rawVerb)
                || "PATCH".equals(rawVerb) || "DELETE".equals(rawVerb)) ? rawVerb : "GET";
        activity.runHttp(() -> {
            JSONObject out = new JSONObject();
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setRequestMethod(verb);
                connection.setConnectTimeout(15000);
                connection.setReadTimeout(20000);
                connection.setInstanceFollowRedirects(false);
                JSONObject headers = headersJson == null || headersJson.trim().isEmpty()
                        ? new JSONObject() : new JSONObject(headersJson);
                java.util.Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String rawKey = keys.next();
                    String name = rawKey.replace("\r", "").replace("\n", "").trim();
                    String value = headers.optString(rawKey, "").replace("\r", "").replace("\n", "").trim();
                    if (!name.isEmpty() && !value.isEmpty()
                            && !name.equalsIgnoreCase("host")
                            && !name.equalsIgnoreCase("content-length")
                            && !name.equalsIgnoreCase("connection")) {
                        connection.setRequestProperty(name, value);
                    }
                }
                if (body != null && !body.isEmpty() && !"GET".equals(verb) && !"HEAD".equals(verb)) {
                    connection.setDoOutput(true);
                    try (java.io.OutputStream stream = connection.getOutputStream()) {
                        stream.write(body.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    }
                }
                int status = connection.getResponseCode();
                java.io.InputStream raw = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
                if (raw != null) {
                    byte[] chunk = new byte[8192];
                    int read;
                    while ((read = raw.read(chunk)) != -1 && bytes.size() < 2 * 1024 * 1024) {
                        bytes.write(chunk, 0, read);
                    }
                    raw.close();
                }
                JSONObject respHeaders = new JSONObject();
                for (java.util.Map.Entry<String, java.util.List<String>> entry : connection.getHeaderFields().entrySet()) {
                    String key = entry.getKey();
                    if (key == null || entry.getValue() == null || entry.getValue().isEmpty()) continue;
                    String lower = key.toLowerCase(Locale.ROOT);
                    if (lower.startsWith("x-") || lower.equals("sessionid") || lower.equals("session_id") || lower.equals("authorization") || lower.equals("content-type")) {
                        respHeaders.put(key, entry.getValue().get(0));
                    }
                }
                out.put("status", status);
                out.put("headers", respHeaders);
                out.put("body", new String(bytes.toByteArray(), java.nio.charset.StandardCharsets.UTF_8));
            } catch (Exception err) {
                try {
                    out.put("status", 0);
                    out.put("error", err.getMessage() == null ? err.getClass().getSimpleName() : err.getMessage());
                } catch (Exception ignored) { }
            } finally {
                if (connection != null) connection.disconnect();
            }
            activity.postToPage("window.__onAllenHttp && window.__onAllenHttp("
                    + JSONObject.quote(reqId == null ? "" : reqId) + ","
                    + JSONObject.quote(out.toString()) + ");");
        });
        return "";
    }

    static boolean allenAllowed(String url) {
        if (url == null) return false;
        try {
            URL parsed = new URL(url);
            String host = parsed.getHost() == null ? "" : parsed.getHost().toLowerCase(Locale.ROOT);
            return "https".equals(parsed.getProtocol())
                    && (parsed.getPort() == -1 || parsed.getPort() == 443) && parsed.getUserInfo() == null
                    && (host.equals("api.allen-live.in") || host.equals("allen.in"));
        } catch (Exception err) {
            return false;
        }
    }

    @JavascriptInterface
    public String serverUrl() {
        return activity != null ? activity.serverUrl() : "";
    }

    static String nowIso() {
        return iso(new Date());
    }

    private static String iso(Date date) {
        SimpleDateFormat iso = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        iso.setTimeZone(java.util.TimeZone.getTimeZone("UTC"));
        return iso.format(date);
    }

    static String error(String message) {
        JSONObject out = new JSONObject();
        try {
            out.put("error", message);
        } catch (Exception ignored) {
            return "{\"error\":\"Bridge error\"}";
        }
        return out.toString();
    }

    static String error(Exception err) {
        return error(err.getMessage() == null ? err.getClass().getSimpleName() : err.getMessage());
    }
}
