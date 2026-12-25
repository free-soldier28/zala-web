package ru.zalaweb.tv.core;

import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Хосты, которым разрешено открываться в WebView. Остальные адреса блокируются:
 * JS-мост ZalaNative (управление плеером, сопряжение, обновление, выход)
 * доступен любой странице, загруженной в WebView, поэтому чужая страница —
 * по ссылке, редиректу или из iframe — не должна загрузиться.
 *
 * Список задаётся в одном месте — AppConfig. Без Android-зависимостей,
 * проверяется JDK-тестом (android/test).
 */
public final class HostAllowlist {
    private final Set<String> hosts = new LinkedHashSet<String>();

    public HostAllowlist(String commaSeparated) {
        add(commaSeparated);
    }

    /** Добавить хосты через запятую; пустые элементы пропускаются. */
    public void add(String commaSeparated) {
        if (commaSeparated == null) return;
        for (String item : commaSeparated.split(",")) {
            String host = normalize(item);
            if (!host.isEmpty()) hosts.add(host);
        }
    }

    /** Число хостов в списке. */
    public int size() {
        return hosts.size();
    }

    /** Хост уже в списке (без учёта регистра). */
    public boolean contains(String host) {
        return hosts.contains(normalize(host));
    }

    /**
     * Разрешено ли открыть адрес: только http(s) на хост из списка.
     * about:blank — пустая страница WebView, она безопасна; file:, data:, javascript:
     * и прочие схемы не открываются.
     */
    public boolean isAllowed(String url) {
        String value = url == null ? "" : url.trim();
        // у about:blank нет «://», поэтому схема из него не разбирается
        if ("about:blank".equalsIgnoreCase(value)) return true;
        String scheme = schemeOf(value);
        if (!"http".equals(scheme) && !"https".equals(scheme)) return false;
        String host = hostOf(value);
        return host != null && hosts.contains(host);
    }

    /** Схема адреса в нижнем регистре или null, если её нет. */
    public static String schemeOf(String url) {
        if (url == null) return null;
        int end = url.indexOf("://");
        if (end <= 0) return null;
        return url.substring(0, end).toLowerCase(Locale.US);
    }

    /**
     * Хост адреса (нижний регистр) или null. Разбор ручной: WebView присылает
     * адреса с незакодированными кириллицей и пробелами, которые URI отбрасывает.
     * Данные пользователя до «@» отбрасываются — host@evil.com это хост evil.com.
     */
    public static String hostOf(String url) {
        if (url == null) return null;
        String value = url.trim();
        int schemeEnd = value.indexOf("://");
        if (schemeEnd < 0) return null;
        String rest = value.substring(schemeEnd + 3);
        int end = rest.length();
        end = cutAt(rest, '/', end);
        end = cutAt(rest, '?', end);
        end = cutAt(rest, '#', end);
        String authority = rest.substring(0, end);
        int at = authority.lastIndexOf('@');
        if (at >= 0) authority = authority.substring(at + 1);
        if (authority.startsWith("[")) {
            // IPv6-литерал: [::1] или [fe80::1%wlan0]:8080
            int bracket = authority.indexOf(']');
            if (bracket < 0) return null;
            authority = authority.substring(1, bracket);
        } else {
            int colon = authority.indexOf(':');
            if (colon >= 0) authority = authority.substring(0, colon);
        }
        String host = normalize(authority);
        return host.isEmpty() ? null : host;
    }

    private static int cutAt(String value, char stop, int end) {
        int at = value.indexOf(stop);
        return at >= 0 && at < end ? at : end;
    }

    /** Нижний регистр и без скобок IPv6-литерала — как в hostOf. */
    private static String normalize(String host) {
        String value = host == null ? "" : host.trim().toLowerCase(Locale.US);
        if (value.startsWith("[") && value.endsWith("]") && value.length() > 2) {
            value = value.substring(1, value.length() - 1);
        }
        return value;
    }
}
