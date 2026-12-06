package com.wordleaf.probe;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.FileNotFoundException;
import java.lang.reflect.Method;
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
        if (value == null) throw new Exception("WebView evaluation timed out");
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

    private void verifyNative(Activity activity) throws Exception {
        require("true".equals(eval("return WordleafLocal.saveProgress(null)===false && " +
            "WordleafLocal.saveProgress(JSON.stringify({selected:0,goal:20,cursor:null,days:{},due:{}}))===false")),
            "Native validation accepted null");
        JSONObject nativeData = snapshot("WordleafLocal.readProgress()");
        require(nativeData.getJSONObject("cursor").getInt("0") == 2, "Native progress was not advanced");
        Uri update = Uri.parse("content://com.wordleaf.study.updates/update.apk");
        try {
            activity.getContentResolver().openFileDescriptor(update, "w");
            throw new Exception("Update provider accepted write mode");
        } catch (FileNotFoundException | SecurityException expected) {
            // Read access is restricted to the APK path and a URI grant.
        }
        try {
            activity.getContentResolver().getType(update.buildUpon().appendPath("other.apk").build());
            throw new Exception("Update provider accepted wrong path");
        } catch (IllegalArgumentException | SecurityException expected) {
            // The provider rejected a different path.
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
            boolean seed = "seed".equals(args.getString("phase"));
            boolean legacy = "1.1.0".equals(args.getString("baseline"));
            Intent launch = getTargetContext().getPackageManager().getLaunchIntentForPackage("com.wordleaf.study");
            require(launch != null, "Missing launch activity");
            Activity activity = startActivitySync(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            runOnMainSync(() -> web = find(activity.getWindow().getDecorView()));
            require(web != null, "Missing WebView");
            waitFor("document.querySelector('[data-act=learn]')");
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
            if (!seed) {
                require("true".equals(eval("return JSON.parse(ProgressBackup.encode(JSON.parse(" +
                    "localStorage.getItem('wordleaf1')),books)).progress.cursor[0]===1")), "Backup encoding failed");
                eval("document.querySelector('#sheet').click();document.querySelector('#sheet').click()");
                waitFor("JSON.parse(WordleafLocal.readProgress()).cursor?.[0]===2");
                verifyNative(activity);
            }
            report.putString("status", "PASS");
            finish(Activity.RESULT_OK, report);
        } catch (Throwable error) {
            report.putString("error", error.toString());
            finish(Activity.RESULT_CANCELED, report);
        }
    }
}
