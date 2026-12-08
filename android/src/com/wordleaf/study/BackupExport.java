package com.wordleaf.study;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;
import android.widget.Toast;

import java.io.BufferedWriter;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class BackupExport {
    private static final int LIMIT = 32 * 1024 * 1024;
    private static final ExecutorService DISK = Executors.newSingleThreadExecutor();
    private static final String PREFIX = "wordleaf-export-";
    private final WeakReference<MainActivity> owner;
    private final Context context;
    private File pending;
    private boolean busy;

    BackupExport(MainActivity activity, Bundle state) {
        owner = new WeakReference<>(activity);
        context = activity.getApplicationContext();
        String filename = state == null ? null : state.getString("pendingExport");
        if (filename != null && filename.matches(PREFIX + "[0-9]+\\.json")) {
            pending = new File(context.getCacheDir(), filename);
            if (pending.isFile()) busy = true;
            else pending = null;
        }
        DISK.execute(() -> {
            File[] files = context.getCacheDir().listFiles((dir, name) -> name.startsWith(PREFIX));
            if (files == null) return;
            long expires = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            for (File file : files) if (!file.getName().equals(filename) && file.lastModified() < expires) file.delete();
        });
    }

    void save(Bundle state) {
        if (pending != null) state.putString("pendingExport", pending.getName());
    }

    void start(String data, String filename) {
        MainActivity activity = owner.get();
        if (activity == null) return;
        activity.runOnUiThread(() -> {
            if (activity.isFinishing() || activity.isDestroyed()) return;
            if (busy) { toast("已有一份备份正在导出"); return; }
            if (data == null || data.length() > LIMIT || filename == null ||
                !filename.matches("[A-Za-z0-9_-]{1,80}\\.json")) {
                toast("无法导出此备份");
                return;
            }
            busy = true;
            DISK.execute(() -> prepare(data, filename));
        });
    }

    private void prepare(String data, String filename) {
        File temp = null;
        try {
            temp = File.createTempFile(PREFIX, ".json", context.getCacheDir());
            try (BufferedWriter writer = new BufferedWriter(
                new OutputStreamWriter(new FileOutputStream(temp), StandardCharsets.UTF_8))) {
                for (int start = 0; start < data.length(); start += 8192) {
                    writer.write(data, start, Math.min(8192, data.length() - start));
                    writer.flush();
                    if (temp.length() > LIMIT) throw new IOException("Backup exceeds size limit");
                }
            }
            File source = temp;
            MainActivity activity = owner.get();
            if (activity == null) { source.delete(); return; }
            activity.runOnUiThread(() -> {
                if (activity.isFinishing() || activity.isDestroyed()) {
                    DISK.execute(source::delete);
                    return;
                }
                pending = source;
                try {
                    activity.startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, filename), MainActivity.WRITE_BACKUP);
                } catch (RuntimeException e) {
                    Log.w(MainActivity.TAG, "Cannot open backup destination", e);
                    finish(null);
                    toast("无法打开备份保存窗口");
                }
            });
        } catch (IOException | RuntimeException e) {
            if (temp != null) temp.delete();
            Log.w(MainActivity.TAG, "Cannot prepare backup", e);
            complete("备份导出失败");
        }
    }

    void finish(Uri destination) {
        File source = pending;
        pending = null;
        if (source == null) return;
        DISK.execute(() -> {
            String message = null;
            try {
                if (destination != null) {
                    try (FileInputStream input = new FileInputStream(source); OutputStream output = open(destination)) {
                        if (output == null) throw new IOException("No destination stream");
                        byte[] buffer = new byte[16384];
                        for (int count; (count = input.read(buffer)) != -1;) output.write(buffer, 0, count);
                    }
                    message = "备份文件已保存";
                }
            } catch (IOException | RuntimeException e) {
                Log.w(MainActivity.TAG, "Cannot save backup file", e);
                message = "备份导出失败";
            } finally { source.delete(); }
            complete(message);
        });
    }

    private OutputStream open(Uri destination) throws IOException {
        try { return context.getContentResolver().openOutputStream(destination, "wt"); }
        catch (IllegalArgumentException | UnsupportedOperationException e) {
            return context.getContentResolver().openOutputStream(destination, "w");
        }
    }

    private void complete(String message) {
        MainActivity activity = owner.get();
        if (activity != null) activity.runOnUiThread(() -> {
            busy = false;
            if (message != null) toast(message);
        });
    }

    private void toast(String message) {
        Toast.makeText(context, message, Toast.LENGTH_SHORT).show();
    }
}
