package ru.zalaweb.tv.core;

/**
 * Адреса обёртки — в одном месте: стартовый адрес веб-приложения и хосты,
 * которым разрешено открываться в WebView (остальные блокируются, иначе
 * JS-мост ZalaNative достался бы чужой странице).
 */
public final class AppConfig {
    private AppConfig() { }

    /** Стартовый адрес веб-приложения (GitHub Pages). */
    public static final String DEFAULT_URL = "https://free-soldier28.github.io/zala-web/";

    /** Хосты для навигации в WebView, через запятую. */
    public static final String ALLOWED_HOSTS = "free-soldier28.github.io";

    /** Список для WebView: хосты из ALLOWED_HOSTS. */
    public static HostAllowlist navigationAllowlist() {
        return new HostAllowlist(ALLOWED_HOSTS);
    }
}
