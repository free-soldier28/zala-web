package ru.zalaweb.tv;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import ru.zalaweb.tv.core.AppConfig;
import ru.zalaweb.tv.core.HostAllowlist;

/**
 * Тонкая WebView-обёртка для zala-web под Android TV.
 *
 * Зачем: браузеры на ТВ (например, Яндекс.Браузер ТВ) перехватывают D-pad
 * и превращают его в виртуальный курсор — клавиатурные события в страницу
 * не доходят. Здесь Activity сама получает кнопки пульта в dispatchKeyEvent
 * и отправляет их в страницу как keydown-события, которые понимает
 * телевизионный интерфейс (src/tv/TvPlayer.tsx).
 *
 * Адрес по умолчанию и хосты, которым разрешено открываться в WebView, — AppConfig.
 * Для отладки адрес можно переопределить extra-параметром, но только в
 * debuggable-сборке:
 * am start -n ru.zalaweb.tv/.MainActivity -e url http://...
 */
public class MainActivity extends Activity {
    private static final String TAG = "ZalaTV";
    private WebView web;
    private LocalControlServer controlServer;
    private DiscoveryResponder discovery;
    private UpdateManager updateManager;
    /** Хосты, которым разрешена навигация в WebView (см. AppConfig). */
    private final HostAllowlist allowedHosts = AppConfig.navigationAllowlist();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setFocusable(true);
        web.setFocusableInTouchMode(true);
        web.requestFocus();

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        // ТВ-пульт не даёт «жеста пользователя» для автоплея — разрешаем звук сразу
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        // «androidtv» в UA включает ТВ-интерфейс даже без эвристики по размеру окна
        s.setUserAgentString(s.getUserAgentString() + " AndroidTV");

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            WebView.setWebContentsDebuggingEnabled(true);
        }

        // JS-мост ZalaNative доступен любой странице, загруженной в WebView:
        // открывать можно только свои хосты. Адрес из extra «url» разрешён
        // debuggable-сборке, иначе стороннее приложение на ТВ открыло бы в
        // обёртке свой адрес с доступом к мосту
        final String url = startUrl(getIntent());
        if (!url.equals(AppConfig.DEFAULT_URL)) allowedHosts.add(HostAllowlist.hostOf(url));

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return !allowedHosts.isAllowed(url);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // true — не загружать: чужой хост, в том числе в iframe и по редиректу
                return !allowedHosts.isAllowed(request.getUrl().toString());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                Log.w(TAG, "load error: " + request.getUrl() + " " + error.getDescription());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.d(TAG, m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });

        // локальное управление для аддона HA: HTTP-сервер + UDP-обнаружение
        controlServer = new LocalControlServer(this);
        controlServer.start();
        discovery = new DiscoveryResponder(controlServer);
        discovery.start();
        updateManager = new UpdateManager(this);
        web.addJavascriptInterface(new Bridge(), "ZalaNative");

        setContentView(web);
        if (savedInstanceState == null) {
            web.loadUrl(url);
        } else if (web.restoreState(savedInstanceState) == null) {
            // состояние не сохранилось — открываем заново
            web.loadUrl(url);
        }
    }

    /**
     * Пересоздание Activity (смена языка или плотности, «Don't keep activities»):
     * сохраняем историю WebView, иначе после пересоздания открывается пустая страница.
     */
    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (web != null) web.saveState(outState);
    }

    /**
     * launchMode="singleTask": повторный запуск уже открытого приложения приходит
     * сюда. Новый intent заменяет старый; если в нём задан разрешённый адрес —
     * открываем его, обычный запуск из лаунчера страницу не перезагружает.
     */
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String url = startUrl(intent);
        if (web != null && !url.equals(AppConfig.DEFAULT_URL)) {
            allowedHosts.add(HostAllowlist.hostOf(url));
            web.loadUrl(url);
        }
    }

    @Override
    protected void onDestroy() {
        if (discovery != null) discovery.stop();
        if (controlServer != null) controlServer.stop();
        if (updateManager != null) updateManager.destroy();
        super.onDestroy();
    }

    /** JS-мост для веб-плеера (src/remote): временный код сопряжения и отчёты о состоянии. */
    private class Bridge {
        @JavascriptInterface
        public void setPairingCode(String code) {
            if (controlServer != null) controlServer.setPairingCode(code);
        }

        @JavascriptInterface
        public void clearPairingCode() {
            if (controlServer != null) controlServer.clearPairingCode();
        }

        @JavascriptInterface
        public boolean isPaired() {
            return controlServer != null && controlServer.isPaired();
        }

        @JavascriptInterface
        public void reportState(String json) {
            if (controlServer != null) controlServer.setStateJson(json);
        }

        @JavascriptInterface
        public void reportCatalog(String json) {
            if (controlServer != null) controlServer.setCatalogJson(json);
        }

        @JavascriptInterface
        public String getDeviceName() {
            return controlServer != null ? controlServer.getDeviceName() : "ZALA TV";
        }

        @JavascriptInterface
        public String getVersionInfo() {
            return updateManager != null ? updateManager.versionInfo() : "{}";
        }

        @JavascriptInterface
        public void checkUpdate() {
            if (updateManager != null) updateManager.check();
        }

        @JavascriptInterface
        public void installUpdate(String url) {
            if (updateManager != null) updateManager.installUpdate(url);
        }

        /** Полное закрытие приложения: остановить сервисы и завершить процесс. */
        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (discovery != null) discovery.stop();
                    if (controlServer != null) controlServer.stop();
                    if (updateManager != null) updateManager.destroy();
                    finishAndRemoveTask();
                    // небольшая пауза, чтобы Activity успела штатно завершиться,
                    // затем гарантированно убиваем процесс (приложение полностью закрыто)
                    new Handler(Looper.getMainLooper()).postDelayed(new Runnable() {
                        @Override public void run() {
                            android.os.Process.killProcess(android.os.Process.myPid());
                        }
                    }, 250);
                }
            });
        }
    }

    /** Выполнить JS в веб-плеере (из потока локального HTTP-сервера). */
    void runJs(final String js) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (web != null) web.evaluateJavascript(js, null);
            }
        });
    }

    void dispatchCommandToPage(String json) {
        runJs("window.__zalaRemoteCommand && window.__zalaRemoteCommand(" + json + ")");
    }

    void notifyPaired() {
        runJs("window.__zalaPaired && window.__zalaPaired()");
    }

    void notifyUnpaired() {
        runJs("window.__zalaUnpaired && window.__zalaUnpaired()");
    }

    /**
     * Какой адрес открыть: extra «url» или адрес по умолчанию. Extra действует
     * только в debuggable-сборке и только для http(s). Чтение extras чужого
     * intent (Activity экспортирована) обёрнуто в try: нестандартный тип extra
     * или чужой Parcelable не должен ронять приложение.
     */
    private String startUrl(Intent intent) {
        String url = debugUrl(intent);
        return url != null ? url : AppConfig.DEFAULT_URL;
    }

    private String debugUrl(Intent intent) {
        if (!isDebuggable() || intent == null) return null;
        try {
            if (!intent.hasExtra("url")) return null;
            String url = intent.getStringExtra("url");
            if (url == null) return null;
            url = url.trim();
            if (url.isEmpty()) return null;
            String scheme = HostAllowlist.schemeOf(url);
            return "http".equals(scheme) || "https".equals(scheme) ? url : null;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    /** Debuggable-сборка (android:debuggable): только ей разрешён адрес из extra. */
    private boolean isDebuggable() {
        return (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
    }

    private void hideSystemUi() {
        getWindow().getDecorView().setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) {
            web.onResume();
            web.requestFocus();
        }
        hideSystemUi();
    }

    @Override
    protected void onPause() {
        if (web != null) web.onPause();
        super.onPause();
    }

    /** Кнопка пульта -> имя клавиши для страницы (совпадает с src/tv/keys.ts). */
    private static String keyFor(int keyCode) {
        switch (keyCode) {
            case KeyEvent.KEYCODE_0:
            case KeyEvent.KEYCODE_NUMPAD_0:
                return "0";
            case KeyEvent.KEYCODE_1:
            case KeyEvent.KEYCODE_NUMPAD_1:
                return "1";
            case KeyEvent.KEYCODE_2:
            case KeyEvent.KEYCODE_NUMPAD_2:
                return "2";
            case KeyEvent.KEYCODE_3:
            case KeyEvent.KEYCODE_NUMPAD_3:
                return "3";
            case KeyEvent.KEYCODE_4:
            case KeyEvent.KEYCODE_NUMPAD_4:
                return "4";
            case KeyEvent.KEYCODE_5:
            case KeyEvent.KEYCODE_NUMPAD_5:
                return "5";
            case KeyEvent.KEYCODE_6:
            case KeyEvent.KEYCODE_NUMPAD_6:
                return "6";
            case KeyEvent.KEYCODE_7:
            case KeyEvent.KEYCODE_NUMPAD_7:
                return "7";
            case KeyEvent.KEYCODE_8:
            case KeyEvent.KEYCODE_NUMPAD_8:
                return "8";
            case KeyEvent.KEYCODE_9:
            case KeyEvent.KEYCODE_NUMPAD_9:
                return "9";
            case KeyEvent.KEYCODE_DPAD_UP:
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
                return "ArrowUp";
            case KeyEvent.KEYCODE_DPAD_DOWN:
            case KeyEvent.KEYCODE_CHANNEL_UP:
                return "ArrowDown";
            case KeyEvent.KEYCODE_DPAD_LEFT:
                return "ArrowLeft";
            case KeyEvent.KEYCODE_DPAD_RIGHT:
                return "ArrowRight";
            case KeyEvent.KEYCODE_DPAD_CENTER:
            case KeyEvent.KEYCODE_ENTER:
            case KeyEvent.KEYCODE_NUMPAD_ENTER:
                return "Enter";
            case KeyEvent.KEYCODE_BACK:
                return "Escape";
            case KeyEvent.KEYCODE_MENU:
                return "ContextMenu";
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
                return "MediaPlayPause";
            case KeyEvent.KEYCODE_MEDIA_PLAY:
                return "MediaPlay";
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
                return "MediaPause";
            case KeyEvent.KEYCODE_MEDIA_REWIND:
                return "MediaRewind";
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
                return "MediaFastForward";
            default:
                return null;
        }
    }

    private static int jsKeyCode(String key) {
        switch (key) {
            case "0": return 48;
            case "1": return 49;
            case "2": return 50;
            case "3": return 51;
            case "4": return 52;
            case "5": return 53;
            case "6": return 54;
            case "7": return 55;
            case "8": return 56;
            case "9": return 57;
            case "ArrowLeft": return 37;
            case "ArrowUp": return 38;
            case "ArrowRight": return 39;
            case "ArrowDown": return 40;
            case "Enter": return 13;
            case "Escape": return 27;
            case "ContextMenu": return 93;
            case "MediaPlayPause": return 179;
            case "MediaPlay": return 415;
            case "MediaPause": return 19;
            case "MediaRewind": return 412;
            case "MediaFastForward": return 417;
            default: return 0;
        }
    }

    private static String eventJson(String key) {
        int kc = jsKeyCode(key);
        return "key:'" + key + "',code:'" + key + "',keyCode:" + kc + ",which:" + kc
                + ",bubbles:true,cancelable:true";
    }

    /** keydown: repeat=true приходит при удержании кнопки (ACTION_DOWN с repeatCount). */
    private void sendKeyDown(String key, boolean repeat) {
        if (web == null) return;
        String ev = eventJson(key);
        String js = "(function(){window.dispatchEvent(new KeyboardEvent('keydown',{" + ev
                + ",repeat:" + (repeat ? "true" : "false") + "}));})()";
        web.evaluateJavascript(js, null);
    }

    /**
     * keyup при отпускании кнопки. Флаг zalaRelease отличает настоящее
     * отпускание от синтетического keyup, который старые версии обёртки
     * отправляли сразу за каждым keydown.
     */
    private void sendKeyUp(String key) {
        if (web == null) return;
        String ev = eventJson(key);
        String js = "(function(){var e=new KeyboardEvent('keyup',{" + ev
                + ",repeat:false});Object.defineProperty(e,'zalaRelease',{value:true});"
                + "window.dispatchEvent(e);})()";
        web.evaluateJavascript(js, null);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        String key = keyFor(event.getKeyCode());
        if (key != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                sendKeyDown(key, event.getRepeatCount() > 0);
            } else if (event.getAction() == KeyEvent.ACTION_UP) {
                sendKeyUp(key);
            }
            return true; // поглощаем события, чтобы WebView не двигал фокус сам
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        // запасной путь, если система всё же прислала Back не через dispatchKeyEvent
        sendKeyDown("Escape", false);
        sendKeyUp("Escape");
    }
}
