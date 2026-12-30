package com.wordleaf.study;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.tts.TextToSpeech;
import android.speech.tts.Voice;
import android.speech.tts.UtteranceProgressListener;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.window.OnBackInvokedCallback;
import android.window.OnBackInvokedDispatcher;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.lang.ref.WeakReference;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

public final class MainActivity extends Activity {
    static final String TAG = "Wordleaf";
    static final String HOST = "wordleaf.app";
    static final String START = "https://" + HOST + "/index.html";
    private static final int PICK_BACKUP = 204;
    static final int WRITE_BACKUP = 205;
    private static final int PAPER = Color.rgb(248, 249, 245);
    private static final Set<String> ASSETS = new HashSet<>(Arrays.asList(
        "InkMist.webp", "day.webp", "night.webp", "dawn.webp", "dusk.webp", "covers.webp",
        "index.html", "app.js", "style.css", "licenses.txt", "CET4_T.json", "CET6_T.json",
        "Level4luan_2_T.json", "Level8luan_2_T.json", "KaoYan_3_T.json",
        "XDF_CET6_Luan.json", "HongBao_2026.json", "examples-LICENSE.txt"));
    private static final Pattern DICTIONARY = Pattern.compile("/api/v2/entries/en/[a-z][a-z '\u2019-]{0,79}");
    private static final Map<String, String> SECURITY_HEADERS;
    static {
        Map<String, String> headers = new HashMap<>();
        headers.put("Content-Security-Policy", "default-src 'self'; connect-src 'self' https://api.dictionaryapi.dev https://api.mymemory.translated.net; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Referrer-Policy", "no-referrer");
        SECURITY_HEADERS = Collections.unmodifiableMap(headers);
    }

    private WebView browser;
    private ProgressStore progress;
    private AppUpdates updates;
    private BackupExport backup;
    private ValueCallback<Uri[]> picked;
    private OnBackInvokedCallback backCallback;
    private TextToSpeech speech;
    private boolean speechReady;
    private String pendingText;
    private String pendingAccent;
    private float pendingRate;
    private int speechRequest;
    private Voice usVoice;
    private Voice ukVoice;
    private String insetScript = "";

    private static final class LocalApp {
        private final WeakReference<MainActivity> owner;
        private final ProgressStore progress;
        private final String version;

        LocalApp(MainActivity activity, ProgressStore progress, String version) {
            owner = new WeakReference<>(activity);
            this.progress = progress;
            this.version = version;
        }

        @JavascriptInterface public String readProgress() { return progress.read(); }
        @JavascriptInterface public boolean saveProgress(String value) { return progress.save(value); }
        @JavascriptInterface public String versionName() { return version; }
        @JavascriptInterface public boolean lowMemory() {
            MainActivity activity = owner.get();
            ActivityManager manager = activity == null ? null : activity.getSystemService(ActivityManager.class);
            return manager != null && manager.isLowRamDevice();
        }

        @JavascriptInterface public void checkUpdate() {
            MainActivity activity = owner.get();
            if (activity != null) activity.runOnUiThread(() -> {
                if (!activity.isFinishing() && !activity.isDestroyed()) activity.updates().check();
            });
        }

        @JavascriptInterface public void autoUpdate() {
            MainActivity activity = owner.get();
            if (activity != null) activity.runOnUiThread(() -> {
                if (!activity.isFinishing() && !activity.isDestroyed()) activity.updates().check(true);
            });
        }

        @JavascriptInterface public void setNight(boolean dark) {
            MainActivity activity = owner.get();
            if (activity != null) activity.runOnUiThread(() -> {
                if (!activity.isDestroyed()) activity.barAppearance(dark);
            });
        }

        @JavascriptInterface public void stopSpeaking() {
            MainActivity activity = owner.get();
            if (activity != null) activity.runOnUiThread(activity::stopSpeech);
        }

        @JavascriptInterface public boolean speak(String word) { return speakEnglish(word, "US"); }

        @JavascriptInterface public boolean speakEnglish(String word, String accent) {
            return speakWithRate(word, accent, 0.93, 0);
        }

        @JavascriptInterface public boolean speakWithRate(String word, String accent, double rate, int id) {
            MainActivity activity = owner.get();
            if (!Double.isFinite(rate) || rate < 0.5 || rate > 2 || id < 0) return false;
            if (activity == null || word == null || word.isEmpty() ||
                    word.length() > TextToSpeech.getMaxSpeechInputLength()) return false;
            activity.runOnUiThread(() -> activity.requestSpeech(word, accent, (float) rate, id));
            return true;
        }

        @JavascriptInterface public void exportBackup(String json, String name) {
            MainActivity activity = owner.get();
            if (activity != null) activity.backup.start(json, name);
        }
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        progress = new ProgressStore(getApplicationContext());
        backup = new BackupExport(this, state);
        browser = new WebView(this);
        browser.setBackgroundColor(PAPER);
        configureWindow();
        configureBrowser();
        setContentView(browser);
        browser.requestApplyInsets();
        if (Build.VERSION.SDK_INT >= 33) {
            backCallback = this::handleBack;
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
        }
        browser.loadUrl(START);
    }

    private AppUpdates updates() {
        if (updates == null) updates = new AppUpdates(this);
        return updates;
    }

    private void requestSpeech(String text, String accent, float rate, int id) {
        if (isFinishing() || isDestroyed()) return;
        // Only the most recent request is relevant if several cards change while TTS loads.
        pendingRate = rate;
        speechRequest = id;
        pendingText = text;
        pendingAccent = accent;
        if (speechReady) {
            speakPending();
        } else if (speech == null) {
            try {
                speech = new TextToSpeech(getApplicationContext(), status ->
                    new android.os.Handler(getMainLooper()).post(() -> initSpeech(status)));
            } catch (RuntimeException error) {
                Log.w(TAG, "Cannot start local speech", error);
                speechUnavailable();
            }
        }
    }

    private void speechEvent(int id, String state) {
        if (browser == null || isDestroyed() || id != speechRequest || id == 0) return;
        if (!"start".equals(state)) speechRequest = 0;
        // Only a numeric request ID and internal event names cross the bridge.
        browser.evaluateJavascript("window.dispatchEvent(new CustomEvent('wordleaf-speech'," +
                "{detail:{id:" + id + ",state:'" + state + "'}}))", null);
    }

    private final UtteranceProgressListener speechListener = new UtteranceProgressListener() {
        private void send(String utterance, String state) {
            if (utterance == null) return;
            runOnUiThread(() -> {
                if (utterance.equals(Integer.toString(speechRequest))) speechEvent(speechRequest, state);
            });
        }
        @Override public void onStart(String id) { send(id, "start"); }
        @Override public void onDone(String id) { send(id, "done"); }
        @SuppressWarnings("deprecation") // This abstract overload is required by older engines.
        @Override public void onError(String id) { send(id, "error"); }
        @Override public void onError(String id, int code) { send(id, "error"); }
        @Override public void onStop(String id, boolean interrupted) { send(id, "stopped"); }
    };

    private void stopSpeech() {
        speechEvent(speechRequest, "stopped");
        pendingText = null;
        if (speechReady && speech != null) speech.stop();
    }

    private void speechUnavailable() {
        speechReady = false;
        if (speech != null) speech.shutdown();
        speech = null;
        if (pendingText != null) {
            pendingText = null;
            if (speechRequest != 0) speechEvent(speechRequest, "error");
            else Toast.makeText(this, "无法朗读，请在系统设置中安装离线英语语音。", Toast.LENGTH_SHORT).show();
        }
    }

    private void speakPending() {
        if (pendingText == null) return;
        Voice voice = "GB".equals(pendingAccent) ? ukVoice : usVoice;
        try {
            if (voice != null && speech.setVoice(voice) == TextToSpeech.SUCCESS &&
                speech.setSpeechRate(pendingRate) == TextToSpeech.SUCCESS &&
                speech.speak(pendingText, TextToSpeech.QUEUE_FLUSH, null,
                        Integer.toString(speechRequest)) == TextToSpeech.SUCCESS) {
                pendingText = null;
                return;
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Local speech failed", e);
        }
        speechUnavailable();
    }

    private void initSpeech(int status) {
        if (speech == null || isDestroyed()) return;
        if (status != TextToSpeech.SUCCESS) {
            speechUnavailable();
            return;
        }
        boolean ready = false;
        try {
            Set<Voice> voices = speech.getVoices();
            if (voices != null) {
                Set<Voice> local = new HashSet<>();
                voices.stream()
                    .filter(candidate -> {
                        if (candidate == null || candidate.isNetworkConnectionRequired()) return false;
                        Locale locale = candidate.getLocale();
                        if (locale == null || !"en".equals(locale.getLanguage())) return false;
                        Set<String> features = candidate.getFeatures();
                        return features == null || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
                    })
                    .forEach(local::add);
                usVoice = pickVoice(local, Locale.US);
                ukVoice = pickVoice(local, Locale.UK);
                ready = usVoice != null && ukVoice != null &&
                        speech.setOnUtteranceProgressListener(speechListener) == TextToSpeech.SUCCESS;
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "Cannot inspect TTS voices", e);
        }
        speechReady = ready;
        if (ready) speakPending();
        else speechUnavailable();
    }

    private static Voice pickVoice(Set<Voice> voices, Locale preferred) {
        return voices.stream().min((a, b) -> {
            int byLocale = Boolean.compare(!preferred.equals(a.getLocale()), !preferred.equals(b.getLocale()));
            return byLocale == 0 ? Integer.compare(b.getQuality(), a.getQuality()) : byLocale;
        }).orElse(null);
    }

    @SuppressWarnings("deprecation") // Android 26–29 use the system UI flags.
    private void barAppearance(boolean dark) {
        int color = dark ? Color.rgb(10,34,35) : PAPER;
        if (Build.VERSION.SDK_INT < 35) {
            getWindow().setStatusBarColor(color);
            if (Build.VERSION.SDK_INT >= 27) getWindow().setNavigationBarColor(color);
        }
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS |
                    WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                controller.setSystemBarsAppearance(dark ? 0 : light, light);
            }
        } else {
            int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 27) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(dark ? 0 : flags);
        }
    }

    private void configureWindow() {
        barAppearance(false);
        if (Build.VERSION.SDK_INT >= 35) {
            browser.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets safe = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                float density = getResources().getDisplayMetrics().density;
                insetScript = "['top','right','bottom','left'].forEach((s,i)=>document.documentElement?.style.setProperty('--android-safe-'+s,[" +
                    (safe.top / density) + "," + (safe.right / density) + "," +
                    (safe.bottom / density) + "," + (safe.left / density) + "][i]+'px'))";
                applyInsets(view);
                return insets;
            });
        }
    }

    private void applyInsets(View view) {
        if (view == browser && !insetScript.isEmpty()) browser.evaluateJavascript(insetScript, null);
    }

    private String versionName() {
        try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; }
        catch (PackageManager.NameNotFoundException e) {
            Log.w(TAG, "Cannot read installed version", e);
            return "";
        }
    }

    private void configureBrowser() {
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setBuiltInZoomControls(true);
        settings.setDisplayZoomControls(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        browser.addJavascriptInterface(new LocalApp(this, progress, versionName()), "WordleafLocal");
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picked != null) picked.onReceiveValue(null);
                picked = callback;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), PICK_BACKUP);
                } catch (ActivityNotFoundException e) {
                    picked.onReceiveValue(null);
                    picked = null;
                    Toast.makeText(MainActivity.this, "无法打开文件选择器", Toast.LENGTH_SHORT).show();
                }
                return true;
            }
        });
        browser.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView view, String url) { applyInsets(view); }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("GET".equals(request.getMethod()) && path != null) {
                    if (!request.isForMainFrame() &&
                        ((origin(uri, "api.dictionaryapi.dev") && DICTIONARY.matcher(path).matches()) ||
                         (origin(uri, "api.mymemory.translated.net") && "/get".equals(path)))) return null;
                    if (origin(uri, HOST) && path.startsWith("/") && ASSETS.contains(path.substring(1))) {
                        String name = path.substring(1);
                        try {
                            return new WebResourceResponse(mime(name), "UTF-8", 200, "OK",
                                SECURITY_HEADERS, getAssets().open(name));
                        } catch (IOException e) { Log.w(TAG, "Missing bundled asset", e); }
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                    SECURITY_HEADERS, new ByteArrayInputStream(new byte[0]));
            }

            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (origin(uri, HOST)) return !"/index.html".equals(uri.getPath());
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme()) &&
                    uri.getUserInfo() == null && uri.getPort() == -1) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri).addCategory(Intent.CATEGORY_BROWSABLE)); }
                    catch (ActivityNotFoundException e) { Log.w(TAG, "No browser for link", e); }
                }
                return true;
            }
        });
    }

    private static boolean origin(Uri uri, String host) {
        return "https".equals(uri.getScheme()) && host.equals(uri.getEncodedAuthority());
    }

    private static String mime(String name) {
        if (name.endsWith(".html")) return "text/html";
        if (name.endsWith(".js")) return "text/javascript";
        if (name.endsWith(".webp")) return "image/webp";
        if (name.endsWith(".css")) return "text/css";
        if (name.endsWith(".json")) return "application/json";
        return "text/plain";
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == PICK_BACKUP && picked != null) {
            picked.onReceiveValue(uri == null ? null : new Uri[]{uri});
            picked = null;
        } else if (request == WRITE_BACKUP) backup.finish(uri);
        else if (request == AppUpdates.INSTALL_ACCESS) updates().afterSettings();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        backup.save(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onPause() {
        if (browser != null) {
            browser.evaluateJavascript("window.Wordleaf && window.Wordleaf.flush()", null);
            browser.onPause();
        }
        stopSpeech();
        super.onPause();
    }

    @Override protected void onStop() {
        if (progress != null) progress.flush(1500);
        super.onStop();
    }

    @Override protected void onResume() {
        super.onResume();
        if (browser != null) browser.onResume();
    }

    @Override protected void onDestroy() {
        if (Build.VERSION.SDK_INT >= 33 && backCallback != null) {
            getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
            backCallback = null;
        }
        if (updates != null) updates.destroy();
        if (picked != null) {
            picked.onReceiveValue(null);
            picked = null;
        }
        speechReady = false;
        if (speech != null) {
            speech.shutdown();
            speech = null;
        }
        if (browser != null) {
            browser.removeJavascriptInterface("WordleafLocal");
            if (browser.getParent() instanceof ViewGroup) ((ViewGroup) browser.getParent()).removeView(browser);
            browser.destroy();
            browser = null;
        }
        super.onDestroy();
    }

    @SuppressWarnings("deprecation") // Android 26–32 use this callback.
    @Override public void onBackPressed() { handleBack(); }

    private void handleBack() {
        if (browser == null) return;
        browser.evaluateJavascript("window.Wordleaf && window.Wordleaf.back()", handled -> {
            if (browser == null || "true".equals(handled)) return;
            if (browser.canGoBack()) browser.goBack();
            else finish();
        });
    }
}
