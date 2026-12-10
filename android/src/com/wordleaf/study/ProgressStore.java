package com.wordleaf.study;

import android.content.Context;
import android.content.SharedPreferences;
import android.system.ErrnoException;
import android.system.Os;
import android.util.AtomicFile;
import android.util.JsonReader;
import android.util.JsonToken;
import android.util.Log;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStreamWriter;
import java.io.StringReader;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

final class ProgressStore {
    private static final int LIMIT = BackupExport.LIMIT;
    private static final ExecutorService DISK = Executors.newSingleThreadExecutor();
    private static volatile String latest;
    private static boolean legacyCleared;
    private final Context context;
    private final AtomicFile snapshot;

    ProgressStore(Context context) {
        this.context = context;
        snapshot = new AtomicFile(new File(context.getFilesDir(), "learning.json"));
    }

    String read() {
        if (latest != null) return latest;
        try {
            return DISK.submit(() -> {
                if (latest != null) return latest;
                try (FileInputStream input = snapshot.openRead()) {
                    if (input.getChannel().size() <= LIMIT) {
                        byte[] bytes = new byte[(int) input.getChannel().size()];
                        int offset = 0;
                        while (offset < bytes.length) {
                            int count = input.read(bytes, offset, bytes.length - offset);
                            if (count < 0) throw new IOException("Incomplete progress file");
                            offset += count;
                        }
                        String saved = new String(bytes, StandardCharsets.UTF_8);
                        if (valid(saved)) return saved;
                    }
                } catch (FileNotFoundException e) {
                    // First launch and upgrades can still have only the preferences copy.
                } catch (IOException e) {
                    Log.w(MainActivity.TAG, "Cannot recover progress file", e);
                }
                return context.getSharedPreferences("learning", Context.MODE_PRIVATE).getString("snapshot", "");
            }).get();
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            Log.w(MainActivity.TAG, "Cannot read saved progress", e);
            return "";
        }
    }

    boolean save(String value) {
        if (!valid(value)) return false;
        Future<Boolean> write = DISK.submit(() -> writeSnapshot(value));
        boolean interrupted = false;
        try {
            // Wait for the actual result so a failed import cannot commit after the UI rolls back.
            while (true) {
                try {
                    return write.get();
                } catch (InterruptedException e) {
                    interrupted = true;
                }
            }
        } catch (ExecutionException e) {
            Log.w(MainActivity.TAG, "Cannot save progress", e);
            return false;
        } finally {
            if (interrupted) Thread.currentThread().interrupt();
        }
    }

    boolean flush(long timeoutMs) {
        if (timeoutMs <= 0) return false;
        try {
            DISK.submit(() -> {}).get(timeoutMs, TimeUnit.MILLISECONDS);
            return true;
        } catch (TimeoutException e) {
            Log.w(MainActivity.TAG, "Timed out flushing progress", e);
            return false;
        } catch (Exception e) {
            if (e instanceof InterruptedException) Thread.currentThread().interrupt();
            Log.w(MainActivity.TAG, "Cannot flush progress", e);
            return false;
        }
    }

    private boolean writeSnapshot(String value) {
        FileOutputStream output = null;
        try {
            output = snapshot.startWrite();
            Writer writer = new OutputStreamWriter(output, StandardCharsets.UTF_8);
            writer.write(value);
            writer.flush();
            output.getFD().sync();
            long writtenInode = Os.fstat(output.getFD()).st_ino;
            snapshot.finishWrite(output);
            output = null;
            // AtomicFile can log a commit failure without throwing.
            try (FileInputStream input = snapshot.openRead()) {
                if (Os.fstat(input.getFD()).st_ino != writtenInode) throw new IOException("Progress file was not replaced");
            }
        } catch (IOException | ErrnoException | RuntimeException e) {
            if (output != null) snapshot.failWrite(output);
            Log.w(MainActivity.TAG, "Cannot write progress file", e);
            return false;
        }
        latest = value;
        clearLegacyPreferences();
        return true;
    }

    private void clearLegacyPreferences() {
        if (legacyCleared) return;
        try {
            SharedPreferences legacy = context.getSharedPreferences("learning", Context.MODE_PRIVATE);
            if (legacy.contains("snapshot")) legacy.edit().remove("snapshot").apply();
            legacyCleared = true;
        } catch (RuntimeException e) {
            Log.w(MainActivity.TAG, "Cannot clear legacy progress preferences", e);
        }
    }

    static boolean valid(String value) {
        if (value == null || value.isEmpty() || value.length() > LIMIT) return false;
        int bytes = 0;
        for (int i = 0; i < value.length(); i++) {
            char character = value.charAt(i);
            bytes += character < 128 ? 1 : character < 2048 ? 2 : 3;
            if (Character.isHighSurrogate(character) && i + 1 < value.length() &&
                Character.isLowSurrogate(value.charAt(i + 1))) {
                i++;
                bytes++;
            }
            if (bytes > LIMIT) return false;
        }
        try (JsonReader json = new JsonReader(new StringReader(value))) {
            boolean cursor = false, days = false, due = false, selected = false, goal = false;
            json.beginObject();
            while (json.hasNext()) {
                switch (json.nextName()) {
                    case "cursor": cursor = json.peek() == JsonToken.BEGIN_OBJECT; break;
                    case "days": days = json.peek() == JsonToken.BEGIN_OBJECT; break;
                    case "due": due = json.peek() == JsonToken.BEGIN_OBJECT; break;
                    case "selected":
                        if (json.peek() != JsonToken.NUMBER) return false;
                        int book = json.nextInt();
                        if (book < 0 || book >= 1000) return false;
                        selected = true;
                        continue;
                    case "goal":
                        if (json.peek() != JsonToken.NUMBER) return false;
                        int count = json.nextInt();
                        if (count < 1 || count > 200) return false;
                        goal = true;
                        continue;
                    default: break;
                }
                json.skipValue();
            }
            json.endObject();
            return cursor && days && due && selected && goal && json.peek() == JsonToken.END_DOCUMENT;
        } catch (IOException | IllegalStateException | NumberFormatException e) {
            return false;
        }
    }
}
