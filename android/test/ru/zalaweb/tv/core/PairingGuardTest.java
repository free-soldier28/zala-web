package ru.zalaweb.tv.core;

/** Срок действия кода сопряжения и лимит попыток ввода. */
public class PairingGuardTest {
    public static void main(String[] args) {
        long now = 1_700_000_000_000L;
        PairingGuard guard = new PairingGuard();

        // без кода сопряжение закрыто
        Check.equal(null, guard.active(now), "без кода активного кода нет");
        Check.equal(PairingGuard.Result.CLOSED, guard.verify("123456", now), "сопряжение не открыто");

        // срок действия
        guard.set("123456", now);
        Check.equal("123456", guard.active(now), "код показан");
        Check.equal("123456", guard.active(now + PairingGuard.TTL_MS), "на границе срока код ещё действует");
        Check.equal(null, guard.active(now + PairingGuard.TTL_MS + 1), "через 10 минут код гаснет");
        Check.equal(PairingGuard.Result.CLOSED, guard.verify("123456", now + PairingGuard.TTL_MS + 1),
                "истёкший код не принимается");
        Check.equal(0, guard.attempts(), "после закрытия счётчик попыток сброшен");

        // формат: 4–12 цифр, ведущие нули сохраняются
        Check.equal(null, codeOf(guard, "12a4", now), "буквы — не код");
        Check.equal(null, codeOf(guard, "123", now), "три цифры — не код");
        Check.equal(null, codeOf(guard, "1234567890123", now), "13 цифр — не код");
        Check.equal(null, codeOf(guard, "", now), "пустая строка — не код");
        Check.equal(null, codeOf(guard, null, now), "null — не код");
        Check.equal("0042", codeOf(guard, " 0042 ", now), "пробелы обрезаются, нули сохраняются");

        // лимит попыток: неверный код можно ввести MAX_ATTEMPTS раз
        guard.set("424242", now);
        for (int attempt = 1; attempt <= PairingGuard.MAX_ATTEMPTS; attempt++) {
            Check.equal(PairingGuard.Result.MISMATCH, guard.verify("000000", now), "неверный код: попытка " + attempt);
            Check.equal(attempt, guard.attempts(), "счётчик попыток " + attempt);
            Check.equal("424242", guard.active(now), "после неверной попытки код ещё действует");
        }
        Check.equal(PairingGuard.Result.EXHAUSTED, guard.verify("424242", now),
                "после исчерпания попыток верный код уже не принять");
        Check.equal(null, guard.active(now), "после исчерпания попыток окно закрыто");
        Check.equal(PairingGuard.Result.CLOSED, guard.verify("424242", now), "закрытое окно отвечает CLOSED");

        // новый код открывает сопряжение заново и сбрасывает счётчик
        guard.set("424242", now);
        Check.equal(0, guard.attempts(), "новый код сбрасывает счётчик попыток");
        Check.equal("424242", guard.active(now), "новый код действует");

        // верный код гаснет после использования
        guard.verify("000000", now);
        Check.equal(PairingGuard.Result.MATCH, guard.verify(" 424242 ", now + 1000), "верный код принимается");
        Check.equal(null, guard.active(now + 1000), "использованный код гаснет");
        Check.equal(0, guard.attempts(), "счётчик попыток сброшен после успеха");
        Check.equal(PairingGuard.Result.CLOSED, guard.verify("424242", now + 1000), "повторно код не принять");

        // окно закрыли вручную
        guard.set("777777", now);
        guard.clear();
        Check.equal(null, guard.active(now), "после clear кода нет");

        // сравнение за постоянное время
        Check.that(PairingGuard.constantTimeEquals("abc", "abc"), "одинаковые строки равны");
        Check.that(!PairingGuard.constantTimeEquals("abc", "abd"), "разные строки не равны");
        Check.that(!PairingGuard.constantTimeEquals("abc", "ab"), "разные длины не равны");
        Check.that(!PairingGuard.constantTimeEquals(null, "abc"), "null не равен строке");
        Check.that(!PairingGuard.constantTimeEquals("abc", null), "строка не равна null");

        Check.done("PairingGuard");
    }

    private static String codeOf(PairingGuard guard, String value, long now) {
        guard.set(value, now);
        return guard.active(now);
    }
}
