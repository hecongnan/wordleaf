package com.wordleaf.study;

import android.content.Context;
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
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class ProgressStore {
    private static final int LIMIT = 8 * 1024 * 1024;
    private static final ExecutorService DISK = Executors.newSingleThreadExecutor();
    private static volatile String latest;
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
        latest = value;
        DISK.execute(() -> {
            if (latest != value) return;
            FileOutputStream output = null;
            try {
                output = snapshot.startWrite();
                Writer writer = new OutputStreamWriter(output, StandardCharsets.UTF_8);
                writer.write(value);
                writer.flush();
                snapshot.finishWrite(output);
            } catch (IOException e) {
                if (output != null) snapshot.failWrite(output);
                Log.e(MainActivity.TAG, "Cannot write progress file", e);
            }
        });
        return true;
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
                        if (book < 0 || book >= 7) return false;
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
