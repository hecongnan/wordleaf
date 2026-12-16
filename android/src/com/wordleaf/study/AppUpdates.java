package com.wordleaf.study;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.widget.ProgressBar;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.LongConsumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

final class AppUpdates {
    static final int INSTALL_ACCESS = 208;
    private static final String API = "https://api.github.com/repos/hecongnan/wordleaf/releases/latest";
    private static final Pattern VERSION = Pattern.compile("(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})(?:\\.(0|[1-9][0-9]{0,8}))?(-[A-Za-z0-9.-]+)?");
    private static final long MAX_APK = 64L * 1024 * 1024;
    private final Activity activity;
    private final SharedPreferences pending;
    private boolean busy;
    private volatile boolean destroyed;
    private volatile HttpsURLConnection activeConnection;
    private volatile AtomicBoolean activeCancel;
    private AlertDialog prompt;

    AppUpdates(Activity activity) {
        this.activity = activity;
        pending = activity.getSharedPreferences("pending-update", Activity.MODE_PRIVATE);
        new Thread(() -> {
            try {
                String installed = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
                if (installed != null && installed.equals(pending.getString("version", ""))) {
                    apk().delete();
                    pending.edit().clear().apply();
                }
            } catch (PackageManager.NameNotFoundException e) {
                Log.w(MainActivity.TAG, "Cannot read update cleanup version", e);
            }
            File[] files = activity.getCacheDir().listFiles((dir, name) ->
                "update.apk".equals(name) || (name.startsWith("wordleaf-update-") && name.endsWith(".apk")));
            if (files == null) return;
            long cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
            for (File file : files) if (file.lastModified() < cutoff) file.delete();
        }, "wordleaf-update-cleanup").start();
    }

    void destroy() {
        destroyed = true;
        AtomicBoolean cancelled = activeCancel;
        activeCancel = null;
        if (cancelled != null) cancelled.set(true);
        disconnectActive();
        dismissPrompt();
    }

    private void showPrompt(AlertDialog dialog) {
        dismissPrompt();
        if (destroyed || activity.isFinishing() || activity.isDestroyed()) return;
        prompt = dialog;
        dialog.setOnDismissListener(d -> { if (prompt == d) prompt = null; });
        dialog.show();
    }

    private void dismissPrompt() {
        AlertDialog dialog = prompt;
        prompt = null;
        if (dialog != null && dialog.isShowing()) {
            try { dialog.dismiss(); }
            catch (RuntimeException e) { Log.w(MainActivity.TAG, "Cannot dismiss update dialog", e); }
        }
    }

    private void clearConnection(HttpsURLConnection connection) {
        if (activeConnection == connection) activeConnection = null;
    }

    private void disconnectActive() {
        HttpsURLConnection connection = activeConnection;
        activeConnection = null;
        if (connection == null) return;
        new Thread(() -> {
            try { connection.disconnect(); }
            catch (RuntimeException e) { Log.w(MainActivity.TAG, "Cannot disconnect update connection", e); }
        }, "wordleaf-update-cancel").start();
    }

    private void cancelDownload(AtomicBoolean cancelled) {
        if (cancelled != null) cancelled.set(true);
        disconnectActive();
    }

    private void message(String text) {
        if (!destroyed && !activity.isFinishing() && !activity.isDestroyed()) {
            Toast.makeText(activity, text, Toast.LENGTH_LONG).show();
        }
    }

    private interface Work { Runnable run() throws Exception; }
    private void background(Work work, Runnable done, AtomicBoolean cancelled) {
        background(work, done, cancelled, false);
    }

    private void background(Work work, Runnable done, AtomicBoolean cancelled, boolean silent) {
        if (destroyed) return;
        if (busy) { message("正在处理更新，请稍候。"); return; }
        busy = true;
        activeCancel = cancelled;
        new Thread(() -> {
            Runnable result;
            try { result = work.run(); }
            catch (Exception e) {
                if (!cancelled.get() && !destroyed) Log.w(MainActivity.TAG, "Update operation failed", e);
                result = () -> { if (!silent) message("更新未完成，请检查网络或重新检查更新。"); };
            }
            Runnable completion = result;
            activity.runOnUiThread(() -> {
                if (activeCancel == cancelled) activeCancel = null;
                busy = false;
                if (destroyed || activity.isFinishing() || activity.isDestroyed()) return;
                done.run();
                if (!cancelled.get()) completion.run();
            });
        }, "wordleaf-update").start();
    }

    private static boolean allowed(URL url) {
        String host = url.getHost();
        return "https".equals(url.getProtocol()) && url.getPort() == -1 && url.getUserInfo() == null &&
            ("api.github.com".equals(host) || "github.com".equals(host) ||
             "release-assets.githubusercontent.com".equals(host) || "objects.githubusercontent.com".equals(host));
    }

    private HttpsURLConnection connect(String address, AtomicBoolean cancelled) throws IOException {
        URL url = new URL(address);
        for (int redirects = 0; redirects <= 5; redirects++) {
            if (cancelled.get() || destroyed) throw new IOException("Cancelled");
            if (!allowed(url)) throw new IOException("Update host not allowed");
            HttpsURLConnection connection = (HttpsURLConnection) url.openConnection();
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(12000);
            connection.setReadTimeout(20000);
            connection.setRequestProperty("User-Agent", "Wordleaf-Android");
            activeConnection = connection;
            if (cancelled.get() || destroyed) {
                clearConnection(connection);
                connection.disconnect();
                throw new IOException("Cancelled");
            }
            boolean keep = false;
            try {
                int status = connection.getResponseCode();
                if (status == 200) { keep = true; return connection; }
                String target = connection.getHeaderField("Location");
                if (target == null || (status != 301 && status != 302 && status != 303 && status != 307 && status != 308)) {
                    throw new IOException("Unexpected HTTP status " + status);
                }
                url = new URL(url, target);
            } finally {
                if (!keep) {
                    clearConnection(connection);
                    connection.disconnect();
                }
            }
        }
        throw new IOException("Too many redirects");
    }

    private static void copy(InputStream input, OutputStream output, long limit, LongConsumer progress,
                             AtomicBoolean cancelled) throws IOException {
        byte[] buffer = new byte[16384];
        long count = 0;
        while (!cancelled.get()) {
            int length = input.read(buffer);
            if (length == -1) return;
            count += length;
            if (count > limit) throw new IOException("Unexpected size");
            output.write(buffer, 0, length);
            progress.accept(count);
        }
        throw new IOException("Cancelled");
    }

    static boolean newer(String candidate, String installed) {
        if (candidate == null || installed == null) return false;
        Matcher a = VERSION.matcher(candidate), b = VERSION.matcher(installed);
        if (!a.matches() || !b.matches()) return false;
        for (int i = 1; i <= 3; i++) {
            int left = a.group(i) == null ? 0 : Integer.parseInt(a.group(i));
            int right = b.group(i) == null ? 0 : Integer.parseInt(b.group(i));
            if (left != right) return left > right;
        }
        return a.group(4) == null && b.group(4) != null;
    }

    void check() { check(false); }

    void check(boolean silent) {
        if (destroyed) return;
        if (busy) { if (!silent) message("正在处理更新，请稍候。"); return; }
        if (!silent) message("正在检查更新…");
        AtomicBoolean cancelled = new AtomicBoolean();
        background(() -> {
            HttpsURLConnection connection = connect(API, cancelled);
            JSONObject release;
            try (InputStream input = connection.getInputStream(); ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                copy(input, bytes, 1024 * 1024, count -> {}, cancelled);
                release = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
            } finally {
                clearConnection(connection);
                connection.disconnect();
            }
            String tag = release.getString("tag_name");
            if (!tag.startsWith("v") || !VERSION.matcher(tag.substring(1)).matches()) throw new IOException("Invalid release tag");
            String version = tag.substring(1);
            String current = activity.getPackageManager().getPackageInfo(activity.getPackageName(), 0).versionName;
            if (release.optBoolean("prerelease") || !newer(version, current)) {
                return () -> { if (!silent) message("当前已是最新版本。"); };
            }
            JSONArray assets = release.getJSONArray("assets");
            String name = "Wordleaf-" + version + ".apk";
            String url = "https://github.com/hecongnan/wordleaf/releases/download/" + tag + "/" + name;
            for (int i = 0; i < assets.length(); i++) {
                JSONObject asset = assets.getJSONObject(i);
                if (!url.equals(asset.optString("browser_download_url"))) continue;
                String digest = asset.getString("digest");
                long size = asset.getLong("size");
                if (!digest.matches("sha256:[0-9a-f]{64}") || size <= 0 || size > MAX_APK) throw new IOException("Invalid release asset");
                return () -> showPrompt(new AlertDialog.Builder(activity).setTitle("更新至 v" + version)
                    .setMessage("下载约 " + ((size + 1048575) / 1048576) + " MB。系统将覆盖安装，保留本机学习记录。")
                    .setNegativeButton("稍后", null)
                    .setPositiveButton("下载并更新", (dialog, button) -> download(url, version, digest.substring(7), size)).create());
            }
            throw new IOException("Asset unavailable");
        }, () -> {}, cancelled, silent);
    }

    private File apk() { return new File(activity.getCacheDir(), "update.apk"); }

    @SuppressWarnings("deprecation")
    private void verifyPackage(File file, String version) throws Exception {
        PackageManager manager = activity.getPackageManager();
        int flags = Build.VERSION.SDK_INT >= 28 ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo current = manager.getPackageInfo(activity.getPackageName(), flags);
        PackageInfo incoming = manager.getPackageArchiveInfo(file.getAbsolutePath(), flags);
        if (incoming == null || !current.packageName.equals(incoming.packageName) || !version.equals(incoming.versionName)) {
            throw new IOException("Incompatible update");
        }
        boolean compatible;
        if (Build.VERSION.SDK_INT >= 28) {
            SigningInfo from = current.signingInfo, to = incoming.signingInfo;
            Signature[] fromSigners = from == null ? null : from.getApkContentsSigners();
            Signature[] toHistory = to == null ? null : to.getSigningCertificateHistory();
            compatible = incoming.getLongVersionCode() > current.getLongVersionCode() &&
                from != null && to != null && !from.hasMultipleSigners() && !to.hasMultipleSigners() &&
                fromSigners != null && fromSigners.length == 1 && fromSigners[0] != null &&
                toHistory != null && toHistory.length > 0 &&
                Arrays.asList(toHistory).contains(fromSigners[0]);
        } else {
            Signature[] from = current.signatures, to = incoming.signatures;
            compatible = incoming.versionCode > current.versionCode && from != null && from.length == 1 && Arrays.equals(from, to);
        }
        if (!compatible) throw new IOException("Incompatible signing certificate or version");
    }

    private void verifyDigest(File file, MessageDigest hash, String expected, long size) throws IOException {
        StringBuilder digest = new StringBuilder();
        for (byte b : hash.digest()) digest.append(String.format(Locale.ROOT, "%02x", b & 255));
        if (file.length() != size || !expected.contentEquals(digest)) throw new IOException("APK checksum mismatch");
    }

    private void download(String url, String version, String digest, long size) {
        if (destroyed) return;
        if (busy) { message("正在处理更新，请稍候。"); return; }
        AtomicBoolean cancelled = new AtomicBoolean();
        ProgressBar progress = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        showPrompt(new AlertDialog.Builder(activity).setTitle("正在下载更新").setView(progress)
            .setNegativeButton("取消", (dialog, button) -> cancelDownload(cancelled))
            .setOnCancelListener(dialog -> cancelDownload(cancelled)).create());
        background(() -> {
            File temp = File.createTempFile("wordleaf-update-", ".apk", activity.getCacheDir());
            try {
                MessageDigest hash = MessageDigest.getInstance("SHA-256");
                HttpsURLConnection connection = connect(url, cancelled);
                int[] last = {-1};
                try (InputStream input = new DigestInputStream(connection.getInputStream(), hash);
                     OutputStream output = new FileOutputStream(temp)) {
                    copy(input, output, size, count -> {
                        int percent = (int) (100 * count / size);
                        if (percent != last[0]) {
                            last[0] = percent;
                            activity.runOnUiThread(() -> {
                                if (!destroyed && !cancelled.get()) progress.setProgress(percent);
                            });
                        }
                    }, cancelled);
                } finally {
                    clearConnection(connection);
                    connection.disconnect();
                }
                verifyDigest(temp, hash, digest, size);
                verifyPackage(temp, version);
                if (cancelled.get() || destroyed) return () -> {};
                if (!temp.renameTo(apk()) || !pending.edit().putString("version", version)
                    .putString("digest", digest).putLong("size", size).commit()) throw new IOException("Cannot save installer");
                return this::install;
            } finally { temp.delete(); }
        }, this::dismissPrompt, cancelled);
    }

    private void install() {
        if (destroyed) return;
        try {
            if (!activity.getPackageManager().canRequestPackageInstalls()) {
                showPrompt(new AlertDialog.Builder(activity).setTitle("允许安装更新")
                    .setMessage("在系统设置中允许词叶安装应用，返回后会验证安装包并打开系统安装界面。")
                    .setNegativeButton("取消", null)
                    .setPositiveButton("打开设置", (dialog, button) -> {
                        try {
                            activity.startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + activity.getPackageName())), INSTALL_ACCESS);
                        } catch (RuntimeException e) { message("无法打开系统安装权限设置。"); }
                    }).create());
                return;
            }
            activity.startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(UpdateFile.URI,
                "application/vnd.android.package-archive").addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
        } catch (RuntimeException e) {
            Log.w(MainActivity.TAG, "Cannot open installer", e);
            message("无法打开系统安装界面，请检查系统安装权限。");
        }
    }

    void afterSettings() {
        if (destroyed) return;
        if (!activity.getPackageManager().canRequestPackageInstalls()) { message("已取消安装。"); return; }
        background(() -> {
            File file = apk();
            long size = pending.getLong("size", 0);
            if (size <= 0 || size > MAX_APK || file.length() != size) throw new IOException("Missing verified installer");
            MessageDigest hash = MessageDigest.getInstance("SHA-256");
            try (InputStream input = new DigestInputStream(new FileInputStream(file), hash)) {
                byte[] buffer = new byte[16384];
                while (input.read(buffer) != -1) { /* Hash while reading. */ }
            }
            verifyDigest(file, hash, pending.getString("digest", ""), size);
            verifyPackage(file, pending.getString("version", ""));
            return this::install;
        }, () -> {}, new AtomicBoolean());
    }
}
