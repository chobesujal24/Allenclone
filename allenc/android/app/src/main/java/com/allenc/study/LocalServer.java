package com.allenc.study;

import android.content.Context;
import android.util.Log;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Tiny HTTP server bound to 127.0.0.1 that serves the bundled web app and the
 * user's uploads. Running the UI over http://127.0.0.1 instead of file:// keeps
 * normal URLs, fetch(), Range requests for video and secure-context APIs working
 * exactly like they do with `npm start`.
 */
final class LocalServer {

    private static final Map<String, String> MIME = new HashMap<>();
    private static final Pattern RANGE = Pattern.compile("bytes=(\\d*)-(\\d*)", Pattern.CASE_INSENSITIVE);

    static {
        MIME.put("html", "text/html; charset=utf-8");
        MIME.put("css", "text/css; charset=utf-8");
        MIME.put("js", "application/javascript; charset=utf-8");
        MIME.put("json", "application/json; charset=utf-8");
        MIME.put("webmanifest", "application/manifest+json; charset=utf-8");
        MIME.put("svg", "image/svg+xml");
        MIME.put("png", "image/png");
        MIME.put("jpg", "image/jpeg");
        MIME.put("jpeg", "image/jpeg");
        MIME.put("webp", "image/webp");
        MIME.put("gif", "image/gif");
        MIME.put("ico", "image/x-icon");
        MIME.put("ttf", "font/ttf");
        MIME.put("otf", "font/otf");
        MIME.put("woff", "font/woff");
        MIME.put("woff2", "font/woff2");
        MIME.put("mp4", "video/mp4");
        MIME.put("webm", "video/webm");
        MIME.put("m4a", "audio/mp4");
        MIME.put("mp3", "audio/mpeg");
        MIME.put("pdf", "application/pdf");
        MIME.put("txt", "text/plain; charset=utf-8");
        MIME.put("map", "application/json");
    }

    private final Context context;
    private final File uploadDir;

    private ServerSocket socket;
    private ExecutorService pool;
    private Thread thread;
    private int port;

    LocalServer(Context context) {
        this.context = context.getApplicationContext();
        this.uploadDir = new File(this.context.getFilesDir(), "uploads");
    }

    String start() throws IOException {
        if (!uploadDir.exists()) uploadDir.mkdirs();
        socket = new ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"));
        port = socket.getLocalPort();
        pool = Executors.newFixedThreadPool(4);
        thread = new Thread(new Runnable() {
            @Override
            public void run() {
                while (!socket.isClosed()) {
                    try {
                        final Socket client = socket.accept();
                        pool.execute(new Runnable() {
                            @Override
                            public void run() {
                                handle(client);
                            }
                        });
                    } catch (IOException err) {
                        break;
                    }
                }
            }
        }, "allen-http");
        thread.setDaemon(true);
        thread.start();
        return baseUrl();
    }

    String baseUrl() {
        return "http://127.0.0.1:" + port + "/";
    }

    int port() {
        return port;
    }

    void stop() {
        try {
            if (socket != null) socket.close();
        } catch (IOException ignored) {
            /* nothing to do */
        }
        if (pool != null) pool.shutdownNow();
    }

    /* ----------------------------------------------------------- handling */

    private void handle(Socket client) {
        try {
            client.setSoTimeout(20000);
            InputStream in = new BufferedInputStream(client.getInputStream());
            OutputStream out = new BufferedOutputStream(client.getOutputStream());
            try {
                serve(in, out, client);
            } finally {
                out.flush();
                client.close();
            }
        } catch (Exception err) {
            Log.w("ALLEN", "request failed: " + err.getMessage());
            try {
                client.close();
            } catch (IOException ignored) {
                /* already closed */
            }
        }
    }

    private void serve(InputStream in, OutputStream out, Socket client) throws IOException {
        String requestLine = readLine(in);
        if (requestLine == null || requestLine.isEmpty()) return;
        String[] parts = requestLine.split(" ");
        if (parts.length < 2) return;
        String method = parts[0].toUpperCase(Locale.US);
        String target = parts[1];

        long rangeStart = -1;
        long rangeEnd = -1;
        String line;
        while ((line = readLine(in)) != null && !line.isEmpty()) {
            if (line.toLowerCase(Locale.US).startsWith("range:")) {
                Matcher m = RANGE.matcher(line);
                if (m.find()) {
                    try {
                        rangeStart = m.group(1).isEmpty() ? 0 : Long.parseLong(m.group(1));
                        rangeEnd = m.group(2).isEmpty() ? -1 : Long.parseLong(m.group(2));
                    } catch (NumberFormatException ignored) {
                        rangeStart = -1;
                    }
                }
            }
        }

        if (!"GET".equals(method) && !"HEAD".equals(method)) {
            writeText(out, 405, "Method not allowed");
            return;
        }

        String path = target.split("\\?")[0];
        if (path.contains("..")) {
            writeText(out, 400, "Bad path");
            return;
        }
        if (path.startsWith("/")) path = path.substring(1);
        if (path.isEmpty() || "admin".equals(path) || "admin/".equals(path)) {
            path = path.startsWith("admin") ? "www/admin.html" : "www/index.html";
        }
        boolean head = "HEAD".equals(method);

        if (path.startsWith("uploads/")) {
            File file = new File(uploadDir, path.substring("uploads/".length()));
            if (!file.getParentFile().equals(uploadDir) || !file.isFile()) {
                writeText(out, 404, "Not found");
                return;
            }
            serveFile(out, file, head, rangeStart, rangeEnd);
            return;
        }

        if (path.equals("favicon.ico")) {
            path = "www/assets/img/icon-192.png";
        } else if (!path.startsWith("www/")) {
            // everything else lives under assets/www (css, js, assets/*)
            path = "www/" + path;
        }

        byte[] body;
        try {
            body = readAsset(path);
        } catch (IOException err) {
            writeText(out, 404, "Not found");
            return;
        }
        writeBytes(out, body, mimeOf(path), head, rangeStart, rangeEnd);
    }

    private byte[] readAsset(String path) throws IOException {
        try (InputStream in = context.getAssets().open(path)) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream(Math.max(1024, in.available()));
            byte[] chunk = new byte[16 * 1024];
            int read;
            while ((read = in.read(chunk)) != -1) buffer.write(chunk, 0, read);
            return buffer.toByteArray();
        }
    }

    /** Uploads are streamed from disk so a large video never lands in memory. */
    private void serveFile(OutputStream out, File file, boolean head, long rangeStart, long rangeEnd)
            throws IOException {
        long size = file.length();
        if (size == 0) {
            writeHead(out, 200, mimeOf(file.getName()), 0, 0);
            return;
        }
        long[] span = span(size, rangeStart, rangeEnd);
        if (span == null) {
            write416(out, size);
            return;
        }
        long length = span[1] - span[0] + 1;
        boolean partial = span[0] != 0 || span[1] != size - 1;
        writeHead(out, partial ? 206 : 200, mimeOf(file.getName()), length, size, span);
        if (head) return;
        try (java.io.RandomAccessFile raf = new java.io.RandomAccessFile(file, "r")) {
            raf.seek(span[0]);
            byte[] buffer = new byte[64 * 1024];
            long remaining = length;
            while (remaining > 0) {
                int read = raf.read(buffer, 0, (int) Math.min(buffer.length, remaining));
                if (read <= 0) break;
                out.write(buffer, 0, read);
                remaining -= read;
            }
        }
    }

    private void writeBytes(OutputStream out, byte[] body, String mime, boolean head,
                            long rangeStart, long rangeEnd) throws IOException {
        if (body.length == 0) {
            writeHead(out, 200, mime, 0, 0);
            return;
        }
        long[] span = span(body.length, rangeStart, rangeEnd);
        if (span == null) {
            write416(out, body.length);
            return;
        }
        long length = span[1] - span[0] + 1;
        boolean partial = span[0] != 0 || span[1] != body.length - 1;
        writeHead(out, partial ? 206 : 200, mime, length, body.length, span);
        if (!head) out.write(body, (int) span[0], (int) length);
    }

    private static long[] span(long size, long rangeStart, long rangeEnd) {
        if (rangeStart < 0) return new long[] { 0, size - 1 };
        if (rangeStart >= size) return null;
        long end = (rangeEnd < 0 || rangeEnd >= size) ? size - 1 : rangeEnd;
        if (end < rangeStart) return null;
        return new long[] { rangeStart, end };
    }

    private void writeHead(OutputStream out, int status, String mime, long length,
                           long total, long[] span) throws IOException {
        StringBuilder head = new StringBuilder();
        head.append(status == 206 ? "HTTP/1.1 206 Partial Content\r\n" : "HTTP/1.1 200 OK\r\n");
        head.append("Content-Type: ").append(mime).append("\r\n");
        head.append("Content-Length: ").append(length).append("\r\n");
        head.append("Accept-Ranges: bytes\r\n");
        head.append("Cache-Control: no-cache\r\n");
        head.append("X-Content-Type-Options: nosniff\r\n");
        head.append("Referrer-Policy: no-referrer\r\n");
        head.append("Connection: close\r\n");
        if (mime.startsWith("text/html")) {
            head.append("Content-Security-Policy: ")
                    .append("default-src 'self'; ")
                    .append("img-src 'self' data: blob: https:; ")
                    .append("media-src 'self' https: blob:; ")
                    .append("style-src 'self' 'unsafe-inline'; ")
                    .append("script-src 'self'; ")
                    .append("font-src 'self' data:; ")
                    .append("connect-src 'self' https:; ")
                    .append("frame-src *; ")
                    .append("base-uri 'none'; form-action 'none'\r\n");
        }
        if (status == 206 && span != null) {
            head.append("Content-Range: bytes ").append(span[0]).append("-").append(span[1])
                    .append("/").append(total).append("\r\n");
        }
        head.append("\r\n");
        out.write(head.toString().getBytes("UTF-8"));
    }

    private void writeHead(OutputStream out, int status, String mime, long length, long total)
            throws IOException {
        writeHead(out, status, mime, length, total, null);
    }

    private void write416(OutputStream out, long size) throws IOException {
        String head = "HTTP/1.1 416 Range Not Satisfiable\r\n"
                + "Content-Range: bytes */" + size + "\r\n"
                + "Content-Length: 0\r\nConnection: close\r\n\r\n";
        out.write(head.getBytes("UTF-8"));
    }

    private void writeText(OutputStream out, int status, String message) throws IOException {
        byte[] body = message.getBytes("UTF-8");
        String reason = status == 404 ? "Not Found" : status == 400 ? "Bad Request" : "Error";
        String headers = "HTTP/1.1 " + status + " " + reason + "\r\n"
                + "Content-Type: text/plain; charset=utf-8\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(headers.getBytes("UTF-8"));
        out.write(body);
    }

    private static String mimeOf(String path) {
        int dot = path.lastIndexOf('.');
        if (dot == -1) return "application/octet-stream";
        String ext = path.substring(dot + 1).toLowerCase(Locale.US);
        String mime = MIME.get(ext);
        return mime == null ? "application/octet-stream" : mime;
    }

    /** Reads a single CRLF/LF terminated line without buffering past it. */
    private static String readLine(InputStream in) throws IOException {
        StringBuilder sb = new StringBuilder();
        int c;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') sb.append((char) c);
            if (sb.length() > 8192) break;
        }
        if (c == -1 && sb.length() == 0) return null;
        return sb.toString();
    }
}
