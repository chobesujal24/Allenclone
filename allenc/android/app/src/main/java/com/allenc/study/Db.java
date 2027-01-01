package com.allenc.study;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;

/**
 * On-device SQLite database.
 *
 * The schema comes from the same schema.sql the Node server uses
 * (Gradle copies it into assets), so both editions store content identically.
 * The JavaScript layer talks to it through {@link Bridge}.
 */
final class Db extends SQLiteOpenHelper {

    private static final String NAME = "allenc.db";
    private static final int VERSION = 3;

    private static final String[] TABLES = {
        "meta", "settings", "admin", "subjects", "chapters", "lectures", "announcements", "progress", "doubts"
    };

    private final Context context;

    Db(Context context) {
        super(context.getApplicationContext(), NAME, null, VERSION);
        this.context = context.getApplicationContext();
    }

    @Override
    public void onCreate(SQLiteDatabase db) {
        applySchema(db);
    }

    @Override
    public void onUpgrade(SQLiteDatabase db, int oldVersion, int newVersion) {
        // SQLiteOpenHelper wraps the entire upgrade in a transaction. Keep the
        // previous single-profile rows until the active student claims them.
        if (oldVersion < 2) {
            db.execSQL("ALTER TABLE lectures ADD COLUMN class_type TEXT NOT NULL DEFAULT 'offline'");
            db.execSQL("ALTER TABLE progress RENAME TO progress_v1");
            applySchema(db);
            db.execSQL("INSERT INTO progress(id, lecture_id, percent, updated_at) "
                    + "SELECT id, lecture_id, percent, updated_at FROM progress_v1");
            db.execSQL("DROP TABLE progress_v1");
        } else if (oldVersion < 3) {
            applySchema(db);
        }
    }

    private void applySchema(SQLiteDatabase db) {
        StringBuilder sql = new StringBuilder();
        try (InputStream in = context.getAssets().open("schema.sql");
             BufferedReader reader = new BufferedReader(new InputStreamReader(in, "UTF-8"))) {
            String line;
            while ((line = reader.readLine()) != null) {
                if (line.trim().startsWith("--")) continue;
                sql.append(line).append('\n');
            }
        } catch (Exception err) {
            throw new RuntimeException("Could not read schema.sql: " + err.getMessage(), err);
        }
        for (String statement : sql.toString().split(";")) {
            if (statement.trim().isEmpty()) continue;
            db.execSQL(statement);
        }
    }

    /* ------------------------------------------------------------ binding */

    private static Object[] objectArgs(JSONArray args) {
        if (args == null) return new Object[0];
        Object[] out = new Object[args.length()];
        for (int i = 0; i < out.length; i++) {
            Object value = args.opt(i);
            if (value == null || value == JSONObject.NULL) {
                out[i] = null;
            } else if (value instanceof Boolean) {
                out[i] = ((Boolean) value) ? 1L : 0L;
            } else if (value instanceof Integer || value instanceof Long) {
                out[i] = ((Number) value).longValue();
            } else if (value instanceof Number) {
                double d = ((Number) value).doubleValue();
                out[i] = (d == Math.rint(d) && !Double.isInfinite(d) && Math.abs(d) < 9e15) ? (Object) (long) d : (Object) d;
            } else {
                out[i] = String.valueOf(value);
            }
        }
        return out;
    }

    private static String[] stringArgs(JSONArray args) {
        Object[] objects = objectArgs(args);
        String[] out = new String[objects.length];
        for (int i = 0; i < objects.length; i++) {
            Object value = objects[i];
            if (value == null) out[i] = null;
            else if (value instanceof Long) out[i] = String.valueOf(value);
            else if (value instanceof Double) out[i] = String.valueOf(value);
            else out[i] = String.valueOf(value);
        }
        return out;
    }

    private static JSONArray parseArgs(String argsJson) {
        try {
            if (argsJson == null || argsJson.trim().isEmpty()) return new JSONArray();
            return new JSONArray(argsJson);
        } catch (Exception err) {
            return new JSONArray();
        }
    }

    private static String error(Exception err) {
        JSONObject out = new JSONObject();
        try {
            out.put("error", err.getMessage() == null ? err.getClass().getSimpleName() : err.getMessage());
        } catch (Exception ignored) {
            return "{\"error\":\"Database error\"}";
        }
        return out.toString();
    }

    /* -------------------------------------------------------------- query */

    String query(String sql, String argsJson) {
        Cursor cursor = null;
        try {
            SQLiteDatabase db = getReadableDatabase();
            cursor = db.rawQuery(sql, stringArgs(parseArgs(argsJson)));
            String[] columns = cursor.getColumnNames();
            JSONArray rows = new JSONArray();
            while (cursor.moveToNext()) {
                JSONObject row = new JSONObject();
                for (int i = 0; i < columns.length; i++) {
                    switch (cursor.getType(i)) {
                        case Cursor.FIELD_TYPE_NULL:
                            row.put(columns[i], JSONObject.NULL);
                            break;
                        case Cursor.FIELD_TYPE_INTEGER:
                            row.put(columns[i], cursor.getLong(i));
                            break;
                        case Cursor.FIELD_TYPE_FLOAT:
                            row.put(columns[i], cursor.getDouble(i));
                            break;
                        default:
                            row.put(columns[i], cursor.getString(i));
                            break;
                    }
                }
                rows.put(row);
            }
            JSONObject result = new JSONObject();
            result.put("rows", rows);
            return result.toString();
        } catch (Exception err) {
            return error(err);
        } finally {
            if (cursor != null) cursor.close();
        }
    }

    String exec(String sql, String argsJson) {
        try {
            SQLiteDatabase db = getWritableDatabase();
            db.execSQL(sql, objectArgs(parseArgs(argsJson)));
            return "{\"ok\":true}";
        } catch (Exception err) {
            return error(err);
        }
    }

    /** statements: [["SQL", [args]], ...] executed inside one transaction. */
    String batch(String statementsJson) {
        SQLiteDatabase db = null;
        try {
            db = getWritableDatabase();
            JSONArray list = new JSONArray(statementsJson);
            db.beginTransaction();
            try {
                for (int i = 0; i < list.length(); i++) {
                    JSONArray pair = list.getJSONArray(i);
                    String sql = pair.getString(0);
                    JSONArray args = pair.optJSONArray(1);
                    db.execSQL(sql, objectArgs(args));
                }
                db.setTransactionSuccessful();
            } finally {
                db.endTransaction();
            }
            return "{\"ok\":true}";
        } catch (Exception err) {
            return error(err);
        }
    }

    /* -------------------------------------------------------------- info */

    String info() {
        JSONObject out = new JSONObject();
        try {
            File file = context.getDatabasePath(NAME);
            out.put("file", file.getAbsolutePath());
            out.put("sizeBytes", file.exists() ? file.length() : 0);
            out.put("engine", "SQLite " + android.database.sqlite.SQLiteDatabase.OPEN_READWRITE);
        } catch (Exception err) {
            return error(err);
        }
        return out.toString();
    }

    /** Rows of a table as a JSON array (query() wraps everything in {"rows": [...]}). */
    private JSONArray rowsOf(String table) throws Exception {
        JSONObject wrapped = new JSONObject(query("SELECT * FROM " + table, "[]"));
        if (wrapped.has("error")) throw new java.io.IOException(wrapped.getString("error"));
        return wrapped.getJSONArray("rows");
    }

    File backupFile() {
        File dir = context.getExternalFilesDir(null);
        if (dir == null) dir = context.getFilesDir();
        if (!dir.exists()) dir.mkdirs();
        return new File(dir, "allen-backup.json");
    }

    /** Writes the whole database to a JSON file the owner can copy off the phone. */
    /** The Allie settings row without any AI key: neither the main one nor those of the fallback routes. */
    private static JSONObject withoutKeys(JSONObject row) throws org.json.JSONException {
        JSONObject allie;
        try { allie = new JSONObject(row.optString("value", "{}")); }
        catch (org.json.JSONException unreadable) { allie = new JSONObject(); }
        allie.remove("apiKey");
        JSONArray routes = allie.optJSONArray("fallbacks");
        for (int i = 0; routes != null && i < routes.length(); i++) {
            JSONObject route = routes.optJSONObject(i);
            if (route != null) route.remove("apiKey");
        }
        return row.put("value", allie.toString());
    }

    String exportJson() {
        try {
            JSONObject dump = new JSONObject();
            dump.put("exportedAt", Bridge.nowIso());
            for (String table : TABLES) {
                if ("admin".equals(table)) continue; // password hash
                // Sign-in tokens and other accounts' stored libraries never belong in an export.
                JSONArray rows = rowsOf(table), kept = new JSONArray();
                for (int i = 0; i < rows.length(); i++) {
                    String key = rows.getJSONObject(i).optString("key", "");
                    if (!key.startsWith("client.allenc.cloud.") && !key.startsWith("cloud.") && !key.startsWith("library.")
                            && !key.startsWith("allie.") && !key.startsWith("pin.") && !key.startsWith("files.")
                            && !key.startsWith("allen.auth.") && !key.startsWith("client.allen.auth.")
                            && !key.startsWith("allenc.allen-session.") && !key.startsWith("client.allenc.allen-session.")) kept.put("allie".equals(key) ? withoutKeys(rows.getJSONObject(i)) : rows.get(i));
                }
                dump.put(table, kept);
            }

            File target = backupFile();
            try (java.io.FileOutputStream out = new java.io.FileOutputStream(target)) {
                out.write(dump.toString(2).getBytes("UTF-8"));
            }
            JSONObject result = new JSONObject();
            result.put("ok", true);
            result.put("path", target.getAbsolutePath());
            result.put("sizeBytes", target.length());
            return result.toString();
        } catch (Exception err) {
            return error(err);
        }
    }

    /* ------------------------------------------------------------- backups */

    List<String[]> tables() {
        List<String[]> out = new ArrayList<>();
        for (String table : TABLES) out.add(new String[] { table, "SELECT * FROM " + table });
        return out;
    }
}
