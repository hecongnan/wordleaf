package com.wordleaf.study;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteOpenHelper;
import android.database.sqlite.SQLiteStatement;

import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Stores the same versioned UTF-8 snapshot as Web. All calls run on ProgressStore's disk queue. */
final class LearningDatabase extends SQLiteOpenHelper {
    // A full progress backup may be larger than Android's CursorWindow.
    private static final int CHUNK = 128 * 1024;
    private static LearningDatabase instance;

    static synchronized LearningDatabase get(Context context) {
        if (instance == null) instance = new LearningDatabase(context.getApplicationContext());
        return instance;
    }

    private LearningDatabase(Context context) {
        super(context, "wordleaf.db", null, 1);
    }

    @Override public void onCreate(SQLiteDatabase db) {
        db.execSQL("CREATE TABLE progress (part INTEGER PRIMARY KEY, payload BLOB NOT NULL)");
    }

    @Override public void onUpgrade(SQLiteDatabase db, int prior, int next) {
        throw new IllegalStateException("Missing Wordleaf migration from " + prior + " to " + next);
    }

    String read() {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (Cursor cursor = getReadableDatabase().rawQuery(
                "SELECT part,payload FROM progress ORDER BY part", null)) {
            int part = 0;
            while (cursor.moveToNext()) {
                byte[] chunk = cursor.getBlob(1);
                if (cursor.getInt(0) != part++ || bytes.size() + chunk.length > BackupExport.LIMIT) {
                    return "";
                }
                bytes.write(chunk, 0, chunk.length);
            }
        }
        return new String(bytes.toByteArray(), StandardCharsets.UTF_8);
    }

    void replace(String snapshot) {
        byte[] data = snapshot.getBytes(StandardCharsets.UTF_8);
        SQLiteDatabase db = getWritableDatabase();
        db.beginTransaction();
        try (SQLiteStatement insert = db.compileStatement("INSERT INTO progress(part,payload) VALUES(?,?)")) {
            db.delete("progress", null, null);
            for (int offset = 0; offset < data.length; offset += CHUNK) {
                insert.bindLong(1, offset / CHUNK);
                insert.bindBlob(2, Arrays.copyOfRange(data, offset, Math.min(data.length, offset + CHUNK)));
                insert.executeInsert();
            }
            db.setTransactionSuccessful();
        } finally {
            db.endTransaction();
        }
    }
}
