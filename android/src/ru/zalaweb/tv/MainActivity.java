package ru.zalaweb.tv;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/**
 * Тонкая WebView-обёртка для zala-web под Android TV.
 *
 * Зачем: браузеры на ТВ (например, Яндекс.Браузер ТВ) перехватывают D-pad
 * и превращают его в виртуальный курсор — клавиатурные события в страницу
 * не доходят. Здесь Activity сама получает кнопки пульта в dispatchKeyEvent
 * и отправляет их в страницу как keydown-события, которые понимает
 * телевизионный интерфейс (src/tv/TvPlayer.tsx).
 *
 * Адрес по умолчанию — GitHub Pages; для отладки можно переопределить
 * extra-параметром: am start -n ru.zalaweb.tv/.MainActivity -e url http://...
 */
public class MainActivity extends Activity {
    private static final String TAG = "ZalaTV";
    private static final String DEFAULT_URL = "https://free-soldier28.github.io/zala-web/";
    private WebView web;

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

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return false;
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

        setContentView(web);
        if (savedInstanceState == null) {
            web.loadUrl(startUrl());
        }
    }

    private String startUrl() {
        Intent intent = getIntent();
        if (intent != null && intent.hasExtra("url")) {
            String url = intent.getStringExtra("url");
            if (url != null && !url.isEmpty()) return url;
        }
        return DEFAULT_URL;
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

    private void sendKey(String key, boolean repeat) {
        if (web == null) return;
        int kc = jsKeyCode(key);
        String rep = repeat ? "true" : "false";
        String ev = "key:'" + key + "',code:'" + key + "',keyCode:" + kc + ",which:" + kc
                + ",bubbles:true,cancelable:true";
        String js = "(function(){"
                + "window.dispatchEvent(new KeyboardEvent('keydown',{" + ev + ",repeat:" + rep + "}));"
                + "window.dispatchEvent(new KeyboardEvent('keyup',{" + ev + "}));"
                + "})()";
        web.evaluateJavascript(js, null);
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        String key = keyFor(event.getKeyCode());
        if (key != null) {
            if (event.getAction() == KeyEvent.ACTION_DOWN) {
                sendKey(key, event.getRepeatCount() > 0);
            }
            return true; // поглощаем и keyup, чтобы WebView не двигал фокус сам
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    public void onBackPressed() {
        // запасной путь, если система всё же прислала Back не через dispatchKeyEvent
        sendKey("Escape", false);
    }
}
