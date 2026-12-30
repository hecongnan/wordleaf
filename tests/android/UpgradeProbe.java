package com.wordleaf.probe;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentProvider;
import android.content.ContentProviderClient;
import android.content.Intent;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteException;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

public final class UpgradeProbe extends Instrumentation {
    private Bundle args;
    private WebView web;

    @Override public void onCreate(Bundle data) { args = data; start(); }

    private WebView find(View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView candidate = find(group.getChildAt(i));
                if (candidate != null) return candidate;
            }
        }
        return null;
    }

    private String eval(String script) throws Exception {
        ArrayBlockingQueue<String> response = new ArrayBlockingQueue<>(1);
        String wrapped = "(()=>{try{return (()=>{" + script +
            "})()}catch(error){return 'JS_ERROR:'+error.message}})()";
        runOnMainSync(() -> web.evaluateJavascript(wrapped, response::offer));
        String value = response.poll(8, TimeUnit.SECONDS);
        if (value == null) throw new Exception("WebView evaluation timed out: " + script.substring(0, Math.min(90, script.length())));
        if (value.startsWith("\"JS_ERROR:")) throw new Exception(value);
        return value;
    }

    private void waitFor(String expression) throws Exception {
        for (int i = 0; i < 100; i++) {
            try {
                if ("true".equals(eval("return !!(" + expression + ")"))) return;
            } catch (Exception e) {
                if (!e.getMessage().contains("JS_ERROR:")) throw e;
            }
            Thread.sleep(100);
        }
        throw new Exception("Condition failed: " + expression);
    }

    private JSONObject snapshot(String source) throws Exception {
        return new JSONObject(new JSONArray("[" + eval("return " + source) + "]").getString(0));
    }

    private static void require(boolean valid, String message) throws Exception {
        if (!valid) throw new Exception(message);
    }

    private static Object activityField(Activity activity, String name) throws Exception {
        Field field = activity.getClass().getDeclaredField(name);
        field.setAccessible(true);
        return field.get(activity);
    }

    private static boolean hasProgressStore(Activity activity) {
        try {
            activity.getClassLoader().loadClass("com.wordleaf.study.ProgressStore");
            return true;
        } catch (ClassNotFoundException e) {
            return false;
        }
    }

    private static String readDiskFile(File file) throws IOException {
        try (FileInputStream input = new FileInputStream(file);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int count;
            while ((count = input.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }
            return new String(output.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static boolean sameIntMap(JSONObject actual, JSONObject expected) throws JSONException {
        if (actual == null || expected == null || actual.length() != expected.length()) return false;
        Iterator<String> keys = expected.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            if (!actual.has(key) || actual.getInt(key) != expected.getInt(key)) return false;
        }
        return true;
    }

    private static boolean sameWordEntries(JSONObject actual, JSONObject expected, boolean dueEntry)
            throws JSONException {
        if (actual == null || expected == null || actual.length() != expected.length()) return false;
        Iterator<String> keys = expected.keys();
        while (keys.hasNext()) {
            String key = keys.next();
            JSONObject expectedItem = expected.getJSONObject(key);
            JSONObject actualItem = actual.optJSONObject(key);
            if (actualItem == null) return false;
            JSONObject expectedWord = expectedItem.getJSONObject("word");
            JSONObject actualWord = actualItem.optJSONObject("word");
            if (actualWord == null || !expectedWord.getString("name").equals(actualWord.optString("name", ""))) {
                return false;
            }
            if (dueEntry) {
                if (actualItem.optInt("interval", -1) != expectedItem.getInt("interval") ||
                    actualItem.optLong("at", -1L) != expectedItem.getLong("at")) {
                    return false;
                }
            } else if (!expectedItem.getString("key").equals(actualItem.optString("key", ""))) {
                return false;
            }
        }
        return true;
    }

    private static String readDatabase(File file) throws IOException {
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(file.getPath(), null, SQLiteDatabase.OPEN_READONLY);
             Cursor rows = db.rawQuery("SELECT part,payload FROM progress ORDER BY part", null);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            int part = 0;
            while (rows.moveToNext()) {
                if (rows.getInt(0) != part++) throw new IOException("Missing progress chunk");
                out.write(rows.getBlob(1));
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private void verifyDiskProgress(JSONObject expected, int expectedCursor, boolean requirePositiveRevision)
            throws Exception {
        boolean seed = "seed".equals(args.getString("phase"));
        File file = seed ? new File(getTargetContext().getFilesDir(), "learning.json")
            : getTargetContext().getDatabasePath("wordleaf.db");
        boolean expectRevision = expected.has("revision") && !expected.isNull("revision");
        long expectedRevision = expectRevision ? expected.getLong("revision") : -1L;
        require(!requirePositiveRevision || expectedRevision >= 1L, "Expected positive progress revision");
        JSONObject disk = null;
        String lastProblem = "Disk progress file missing: " + file.getAbsolutePath();
        for (int i = 0; i < 100; i++) {
            if (file.isFile() && file.length() > 0) {
                try {
                    String raw = seed ? readDiskFile(file) : readDatabase(file);
                    if (!raw.trim().isEmpty()) {
                        JSONObject candidate = new JSONObject(raw);
                        JSONObject cursor = candidate.optJSONObject("cursor");
                        long diskRevision = candidate.has("revision") && !candidate.isNull("revision")
                            ? candidate.optLong("revision", -1L) : -1L;
                        if (cursor != null && cursor.optInt("0", -1) == expectedCursor &&
                            (!expectRevision || diskRevision == expectedRevision)) {
                            disk = candidate;
                            break;
                        }
                        lastProblem = "Disk progress not updated yet: cursor=" + cursor + ", revision=" + diskRevision;
                    } else {
                        lastProblem = "Disk progress file is blank";
                    }
                } catch (IOException | JSONException | SQLiteException e) {
                    lastProblem = "Unreadable disk progress file: " + e.getMessage();
                }
            }
            Thread.sleep(100);
        }
        require(disk != null, lastProblem);
        require(file.isFile() && file.length() > 0, "Disk progress file missing or empty");
        JSONObject cursor = disk.getJSONObject("cursor");
        require(cursor.getInt("0") == expectedCursor, "Disk progress cursor mismatch");
        require(sameIntMap(cursor, expected.getJSONObject("cursor")), "Disk progress cursor map mismatch");
        JSONObject days = disk.getJSONObject("days");
        require(days.length() > 0 && sameIntMap(days, expected.getJSONObject("days")), "Disk progress days mismatch");
        JSONObject due = disk.getJSONObject("due");
        require(due.length() > 0 && sameWordEntries(due, expected.getJSONObject("due"), true),
            "Disk progress due mismatch");
        JSONObject fuzzy = disk.getJSONObject("fuzzy");
        require(fuzzy.length() > 0 && sameWordEntries(fuzzy, expected.getJSONObject("fuzzy"), false),
            "Disk progress fuzzy mismatch");
        if (requirePositiveRevision || expectRevision) {
            require(disk.has("revision") && !disk.isNull("revision"), "Disk progress missing revision");
            long diskRevision = disk.getLong("revision");
            require(!requirePositiveRevision || diskRevision >= 1L, "Disk progress revision not positive");
            require(!expectRevision || diskRevision == expectedRevision, "Disk progress revision mismatch");
        }
    }

    private void verifyNative(Activity activity) throws Exception {
        boolean[] zoom = new boolean[1];
        runOnMainSync(() -> zoom[0] = web.getSettings().supportZoom() &&
            web.getSettings().getBuiltInZoomControls() && !web.getSettings().getDisplayZoomControls());
        require(zoom[0], "Pinch zoom must be enabled without covering the flashcard controls");
        require("true".equals(eval("return WordleafLocal.saveProgress(null)===false && " +
            "WordleafLocal.saveProgress(JSON.stringify({selected:0,goal:20,cursor:null,days:{},due:{}}))===false")),
            "Native validation accepted null");
        JSONObject nativeData = snapshot("WordleafLocal.readProgress()");
        require(nativeData.getJSONObject("cursor").getInt("0") == 2, "Native progress was not advanced");
        verifyDiskProgress(nativeData, 2, true);
        Class<?> store = activity.getClassLoader().loadClass("com.wordleaf.study.ProgressStore");
        Method valid = store.getDeclaredMethod("valid", String.class);
        valid.setAccessible(true);
        int limit = 32 * 1024 * 1024;
        String prefix = "{\"selected\":0,\"goal\":20,\"cursor\":{},\"days\":{},\"due\":{},\"note\":\"";
        String suffix = "\"}";
        int remaining = limit - prefix.length() - suffix.length();
        StringBuilder boundary = new StringBuilder(prefix);
        for (int i = 0; i < remaining / 3; i++) boundary.append('词');
        for (int i = 0; i < remaining % 3; i++) boundary.append(' ');
        boundary.append(suffix);
        require((boolean) valid.invoke(null, boundary.toString()) &&
            !(boolean) valid.invoke(null, boundary.append(' ').toString()), "Progress size limit must be 32 MiB in UTF-8");
        Uri update = Uri.parse("content://com.wordleaf.study.updates/update.apk");
        try {
            activity.getContentResolver().openFileDescriptor(update, "w");
            throw new Exception("Update provider accepted write mode");
        } catch (FileNotFoundException | SecurityException expected) {
            // Read access is restricted to the APK path and a URI grant.
        }
        try (ContentProviderClient client = activity.getContentResolver().acquireContentProviderClient(update)) {
            require(client != null, "Update provider unavailable");
            ContentProvider provider = client.getLocalContentProvider();
            require(provider != null, "Update provider is not local to the target process");
            require("application/vnd.android.package-archive".equals(provider.getType(update)),
                "Update provider rejected the installer URI");
            try {
                // ContentResolver.getType can turn the provider's exception into null.
                provider.getType(update.buildUpon().appendPath("other.apk").build());
                throw new Exception("Update provider accepted wrong path");
            } catch (IllegalArgumentException | SecurityException expected) {
                // The provider rejected a different path.
            }
        }
        Class<?> updater = activity.getClassLoader().loadClass("com.wordleaf.study.AppUpdates");
        Method newer = updater.getDeclaredMethod("newer", String.class, String.class);
        newer.setAccessible(true);
        require((boolean) newer.invoke(null, "2.0", "1.9.9") &&
            (boolean) newer.invoke(null, "1.4.0", "1.4.0-rc.1") &&
            !(boolean) newer.invoke(null, "invalid", "1.3.2"), "Unexpected version comparison");
        Method allowed = updater.getDeclaredMethod("allowed", java.net.URL.class);
        allowed.setAccessible(true);
        require((boolean) allowed.invoke(null, new java.net.URL("https://github.com/")) &&
            !(boolean) allowed.invoke(null, new java.net.URL("https://github.com:444/")) &&
            !(boolean) allowed.invoke(null, new java.net.URL("https://github.com.example/")),
            "Unexpected redirect origin validation");
    }

    @Override public void onStart() {
        Bundle report = new Bundle();
        try {
            report.putString("phase", args.getString("phase"));
            boolean seed = "seed".equals(args.getString("phase"));
            boolean reopen = "reopen".equals(args.getString("phase"));
            boolean normal = "normal".equals(args.getString("phase"));
            boolean legacy = "1.1.0".equals(args.getString("baseline"));
            Intent launch = getTargetContext().getPackageManager().getLaunchIntentForPackage("com.wordleaf.study");
            require(launch != null, "Missing launch activity");
            long started = SystemClock.elapsedRealtime();
            Activity activity = startActivitySync(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(() -> web = find(activity.getWindow().getDecorView()));
            require(web != null, "Missing WebView");
            if (reopen || normal) {
                waitFor("document.querySelector('[data-act=resume]')");
                report.putLong("startupMs", SystemClock.elapsedRealtime() - started);
                report.putString("webReadyMs", eval("return Math.round(performance.now())"));
                require(activityField(activity, "speech") == null, "Speech engine started before use");
                JSONObject restored = snapshot("WordleafLocal.readProgress()");
                verifyDiskProgress(restored, 2, true);
                require(restored.getJSONObject("fuzzy").length() == 1 &&
                    restored.getJSONObject("due").length() == 2, "Reopen lost a word or a review");
                eval("document.querySelector('[data-act=resume]').click()");
                if (normal) {
                    // This launch follows the large-snapshot test and uses ordinary compact progress.
                    require(!restored.has("extension"), "Temporary stress data survived a normal save");
                    JSONObject session = restored.getJSONObject("session");
                    String current = session.getJSONArray("items").getJSONObject(session.getInt("position"))
                        .getJSONObject("word").getString("name");
                    waitFor("document.querySelector('#sheet .focus-word')?.textContent===" + JSONObject.quote(current));
                    require("true".equals(eval("return !document.querySelector('#sheet .definition')")),
                        "The next card was revealed without a tap");
                    require("true".equals(eval("const ok=WordleafLocal.speakEnglish('test','GB');" +
                        "WordleafLocal.stopSpeaking();return ok")), "Cannot request speech");
                    require("true".equals(eval("const ok=WordleafLocal.speakWithRate('test','US',0.72,23);" +
                        "WordleafLocal.stopSpeaking();" +
                        "return ok && !WordleafLocal.speakWithRate('test','GB',0,24)")),
                        "Invalid speech rate handling");
                    waitForIdleSync();
                    require(activityField(activity, "pendingText") == null, "Stale speech request");
                    require(Float.valueOf(0.72f).equals(activityField(activity, "pendingRate")),
                        "Speech speed was lost at the WebView bridge");
                    report.putString("status", "PASS");
                    finish(Activity.RESULT_OK, report);
                    return;
                }
                waitFor("document.querySelector('#sheet .focus-word')?.textContent==='explosive'");
                waitFor("document.querySelector('#sheet .definition')");
                eval("document.querySelector('#sheet').click();window.Wordleaf.flush()");
                waitFor("!document.querySelector('#sheet .definition') && " +
                    "document.querySelector('#sheet .focus-word')?.textContent!=='explosive'");
                require(snapshot("WordleafLocal.readProgress()").getJSONObject("cursor").getInt("0") == 2,
                    "Revisiting a card changed the cursor");
                report.putString("status", "PASS");
                finish(Activity.RESULT_OK, report);
                return;
            }
            waitFor("document.querySelector('[data-act=learn]')");
            report.putLong("startupMs", SystemClock.elapsedRealtime() - started);
            eval("document.querySelector('[data-act=learn]').click()");
            waitFor("document.querySelector('#sheet .focus-word')");
            if (seed) {
                eval("document.querySelector('#sheet').click();" +
                    (legacy ? "document.querySelector('#dialog').dispatchEvent(new KeyboardEvent('keydown',{key:'f'}));" : "") +
                    "document.querySelector('#dialog').dispatchEvent(new KeyboardEvent('keydown',{key:'m'}));" +
                    "document.querySelector('#sheet').click()");
            }
            waitFor("document.querySelector('#sheet .focus-word')?.textContent==='explosive'");
            waitFor("JSON.parse(localStorage.getItem('wordleaf1')||'{}').cursor?.[0]===1");
            JSONObject progress = snapshot("localStorage.getItem('wordleaf1')");
            JSONObject due = progress.getJSONObject("due"), fuzzy = progress.getJSONObject("fuzzy");
            JSONObject saved = progress.getJSONObject("saved"), days = progress.getJSONObject("days");
            require(due.length() == 1 && fuzzy.length() == 1 && saved.length() == (legacy ? 1 : 0) &&
                days.length() == 1, "Incomplete progress fixture");
            JSONObject first = due.getJSONObject("0-0");
            String name = first.getJSONObject("word").getString("name");
            require(name.equals(fuzzy.getJSONObject(fuzzy.keys().next()).getJSONObject("word").getString("name")),
                "Upgrade mixed up the word");
            if (legacy) require(name.equals(saved.getJSONObject("0-0").getString("name")), "Legacy collection changed");
            report.putString("snapshot", name + "-1-" + progress.getInt("goal") + "-" +
                first.getInt("interval") + "-" + first.getLong("at") + "-" + days.getInt(days.keys().next()));
            if (seed) {
                if (hasProgressStore(activity)) {
                    verifyDiskProgress(progress, 1, true);
                }
            } else {
                verifyDiskProgress(progress, 1, false);
                require(progress.getInt("schema") == 3, "Upgrade did not migrate the snapshot");
                eval("document.querySelector('#sheet').click()");
                waitFor("document.querySelector('#sheet .definition')");
                eval("document.querySelector('#sheet').click()");
                waitFor("JSON.parse(WordleafLocal.readProgress()).cursor?.[0]===2");
                verifyNative(activity);
                eval("document.body.dataset.beforeReload='yes';window.Wordleaf.flush()");
                runOnMainSync(() -> web.reload());
                waitFor("!document.body.dataset.beforeReload && document.querySelector('#sheet .focus-word')");
                waitFor("JSON.parse(WordleafLocal.readProgress()).cursor?.[0]===2");
                eval("document.querySelector('[aria-label=上一个单词]').click()");
                waitFor("document.querySelector('#sheet .focus-word')?.textContent==='explosive'");
                waitFor("document.querySelector('#sheet .definition')");
                eval("window.Wordleaf.flush()");
                waitFor("JSON.parse(WordleafLocal.readProgress()).session?.revealed===true");
                // Exercise a UTF-8 payload larger than a CursorWindow on the disposable device.
                require("true".equals(eval("const old=WordleafLocal.readProgress();" +
                    "const json=JSON.parse(old);json.extension='词'.repeat(800000);" +
                    "return WordleafLocal.saveProgress(JSON.stringify(json))")), "Large save failed");
                File db = getTargetContext().getDatabasePath("wordleaf.db");
                JSONObject large = new JSONObject(readDatabase(db));
                require(large.getString("extension").length() == 800000, "Truncated multi-chunk save");
                eval("localStorage.removeItem('wordleaf1')");
            }
            report.putString("status", "PASS");
            finish(Activity.RESULT_OK, report);
        } catch (Throwable error) {
            report.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, report);
        }
    }
}
