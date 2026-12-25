package ru.zalaweb.tv.core;

import java.util.ArrayList;
import java.util.List;

/**
 * Мини-харнесс JDK-тестов без JUnit: проверки копятся, в конце печатается
 * сводка и процесс завершается с кодом 1, если что-то провалено.
 */
final class Check {
    private static final List<String> failures = new ArrayList<String>();
    private static int passed;

    private Check() { }

    static void that(boolean condition, String message) {
        if (condition) {
            passed++;
        } else {
            failures.add(message);
        }
    }

    static void equal(Object expected, Object actual, String message) {
        boolean same = expected == null ? actual == null : expected.equals(actual);
        that(same, message + " (ожидалось " + expected + ", получено " + actual + ")");
    }

    /** Итог: сводка и код выхода. */
    static void done(String test) {
        if (failures.isEmpty()) {
            System.out.println("OK   " + test + ": " + passed + " проверок");
            return;
        }
        for (String failure : failures) {
            System.out.println("FAIL " + test + ": " + failure);
        }
        System.out.println(test + ": провалено " + failures.size() + " из " + (passed + failures.size()));
        System.exit(1);
    }
}
