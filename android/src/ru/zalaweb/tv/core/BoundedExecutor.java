package ru.zalaweb.tv.core;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Ограниченный пул обработчиков соединений: не больше workers потоков и queue
 * ожидающих задач. Когда всё занято, новая задача отклоняется сразу, а не копится
 * (поток на каждое соединение позволял исчерпать память и дескрипторы потоком
 * подключений). Потоки — daemon, простаивающие завершаются сами.
 *
 * Без Android-зависимостей — проверяется JDK-тестом (android/test).
 */
public final class BoundedExecutor {
    private static final long IDLE_MS = 30_000L;

    private final ThreadPoolExecutor pool;

    public BoundedExecutor(int workers, int queueSize, String threadName) {
        final AtomicInteger counter = new AtomicInteger(1);
        final String base = threadName;
        this.pool = new ThreadPoolExecutor(workers, workers, IDLE_MS, TimeUnit.MILLISECONDS,
                new ArrayBlockingQueue<Runnable>(queueSize),
                new ThreadFactory() {
                    @Override public Thread newThread(Runnable task) {
                        Thread thread = new Thread(task, base + "-" + counter.getAndIncrement());
                        thread.setDaemon(true);
                        return thread;
                    }
                });
        this.pool.allowCoreThreadTimeOut(true);
    }

    /** true — задача принята; false — потоки и очередь заняты. */
    public boolean execute(Runnable task) {
        try {
            pool.execute(task);
            return true;
        } catch (RejectedExecutionException busy) {
            return false;
        }
    }

    /** Мягкое завершение: новые задачи не принимаются, принятые дорабатывают. */
    public void shutdown() {
        pool.shutdown();
    }

    /** Немедленная остановка: ожидание в задачах (чтение сокета) прерывается. */
    public void shutdownNow() {
        pool.shutdownNow();
    }

    /** Сколько задач сейчас занято пулом: в работе плюс в очереди. */
    public int busy() {
        return pool.getActiveCount() + pool.getQueue().size();
    }
}
