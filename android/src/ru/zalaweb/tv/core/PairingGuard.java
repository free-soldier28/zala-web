package ru.zalaweb.tv.core;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;

/**
 * Временный код сопряжения: срок действия и лимит попыток ввода.
 * Код показывается на экране телевизора, аддон Home Assistant вводит его один раз.
 *
 * Логика вынесена из LocalControlServer без Android-зависимостей, чтобы
 * проверяться JDK-тестом (android/test). Методы синхронизированы: код приходит
 * из JS-моста (поток WebView), проверяется в потоке HTTP-сервера.
 */
public final class PairingGuard {
    /** Код действует 10 минут и только пока окно сопряжения открыто на ТВ. */
    public static final long TTL_MS = 10 * 60 * 1000L;
    /** Сколько раз можно ввести неверный код, прежде чем окно закроется. */
    public static final int MAX_ATTEMPTS = 5;
    private static final int MIN_DIGITS = 4;
    private static final int MAX_DIGITS = 12;

    public enum Result {
        /** Код верный и погашен. */
        MATCH,
        /** Код неверный; попытка посчитана. */
        MISMATCH,
        /** Лимит попыток исчерпан, окно сопряжения закрыто. */
        EXHAUSTED,
        /** Сопряжение не открыто или код истёк. */
        CLOSED
    }

    private String code;
    private long setAt;
    private int attempts;

    /** Показать код с этого момента; не 4–12 цифр — считать, что кода нет. */
    public synchronized void set(String value, long nowMs) {
        String trimmed = value == null ? "" : value.trim();
        if (!trimmed.matches("\\d{4,12}")) {
            clear();
            return;
        }
        code = trimmed;
        setAt = nowMs;
        attempts = 0;
    }

    /** Убрать код (окно сопряжения закрыли). */
    public synchronized void clear() {
        code = null;
        setAt = 0;
        attempts = 0;
    }

    /** Действующий код или null, если его нет или он истёк. Истёкший сбрасывается. */
    public synchronized String active(long nowMs) {
        if (code == null) return null;
        if (nowMs - setAt > TTL_MS) {
            clear();
            return null;
        }
        return code;
    }

    /** Число неверных попыток с момента показа кода. */
    public synchronized int attempts() {
        return attempts;
    }

    /** Проверка введённого кода. Сравнение не зависит от совпадения префикса. */
    public synchronized Result verify(String entered, long nowMs) {
        if (active(nowMs) == null) return Result.CLOSED;
        if (attempts >= MAX_ATTEMPTS) {
            clear();
            return Result.EXHAUSTED;
        }
        if (!constantTimeEquals(code, entered == null ? "" : entered.trim())) {
            attempts++;
            return Result.MISMATCH;
        }
        clear();
        return Result.MATCH;
    }

    /** Побайтовое сравнение за постоянное время. */
    public static boolean constantTimeEquals(String a, String b) {
        if (a == null || b == null) return false;
        byte[] x = a.getBytes(StandardCharsets.UTF_8);
        byte[] y = b.getBytes(StandardCharsets.UTF_8);
        if (x.length != y.length) return false;
        return MessageDigest.isEqual(x, y);
    }
}
