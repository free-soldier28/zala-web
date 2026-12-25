package ru.zalaweb.tv.core;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

/** Лимит соединений: ограниченный пул обработчиков. */
public class BoundedExecutorTest {
    /** Условие, которого ждём в другом потоке. */
    private interface Condition {
        boolean met();
    }

    public static void main(String[] args) throws Exception {
        final int workers = 2;
        final int queue = 3;
        final BoundedExecutor pool = new BoundedExecutor(workers, queue, "test-worker");
        final CountDownLatch release = new CountDownLatch(1);
        final AtomicInteger running = new AtomicInteger();
        final AtomicInteger peak = new AtomicInteger();
        final AtomicInteger done = new AtomicInteger();

        Runnable connection = new Runnable() {
            @Override public void run() {
                peak.accumulateAndGet(running.incrementAndGet(), Math::max);
                try {
                    release.await(10, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                running.decrementAndGet();
                done.incrementAndGet();
            }
        };

        // два обработчика + три места в очереди: пять соединений приняты
        for (int i = 1; i <= workers + queue; i++) {
            Check.that(pool.execute(connection), "соединение " + i + " принято");
        }
        Check.that(!pool.execute(connection), "шестое соединение отклоняется, а не копится");

        final int accepted = workers + queue;
        await(new Condition() {
            @Override public boolean met() { return running.get() == workers; }
        }, "обработчики заняты");
        Check.equal(2, running.get(), "одновременно работают ровно два обработчика");
        Check.equal(accepted, pool.busy(), "в работе и в очереди все принятые соединения");
        Check.equal(0, done.get(), "пока соединения не отпущены, ни одно не обработано");

        // соединения обработаны по мере освобождения обработчиков
        release.countDown();
        await(new Condition() {
            @Override public boolean met() { return done.get() == accepted; }
        }, "все соединения доработаны");
        Check.that(peak.get() <= workers, "лимит одновременно занятых обработчиков не превышен: " + peak.get());
        Check.equal(0, pool.busy(), "очередь опустела");

        // после освобождения пул снова принимает соединения
        final AtomicInteger ran = new AtomicInteger();
        Check.that(pool.execute(new Runnable() {
            @Override public void run() { ran.incrementAndGet(); }
        }), "после освобождения соединения снова принимаются");
        await(new Condition() {
            @Override public boolean met() { return ran.get() == 1; }
        }, "новое соединение обработано");

        // после остановки соединения не принимаются
        pool.shutdown();
        Check.that(!pool.execute(new Runnable() {
            @Override public void run() { throw new AssertionError("задача выполнена после остановки"); }
        }), "после остановки соединения отклоняются");
        pool.shutdownNow();

        // потоки — daemon и с именем пула
        final BoundedExecutor named = new BoundedExecutor(1, 1, "zala-control-conn");
        final AtomicReference<String> threadName = new AtomicReference<String>();
        final AtomicBoolean daemon = new AtomicBoolean();
        named.execute(new Runnable() {
            @Override public void run() {
                threadName.set(Thread.currentThread().getName());
                daemon.set(Thread.currentThread().isDaemon());
            }
        });
        await(new Condition() {
            @Override public boolean met() { return threadName.get() != null; }
        }, "имя потока прочитано");
        Check.that(threadName.get().startsWith("zala-control-conn-"), "поток назван именем пула: " + threadName.get());
        Check.that(daemon.get(), "потоки пула — daemon: не держат процесс");
        named.shutdownNow();

        Check.done("BoundedExecutor");
    }

    /** Ждать условие до 5 секунд; иначе — провал. */
    private static void await(Condition condition, String what) {
        try {
            for (int i = 0; i < 500; i++) {
                if (condition.met()) return;
                Thread.sleep(10);
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
        Check.that(false, "не дождались: " + what);
    }
}
