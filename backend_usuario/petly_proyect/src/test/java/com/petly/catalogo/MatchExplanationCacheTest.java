package com.petly.catalogo;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Supplier;
import org.junit.jupiter.api.Test;

class MatchExplanationCacheTest {
    @Test
    void reusesByUserAndPetUntilFiveMinutes() {
        var clock = new AtomicLong();
        var cache = new MatchExplanationCache(clock::get);
        var calls = new AtomicInteger();
        Supplier<Map<String, Object>> generate = () -> Map.of("generation", calls.incrementAndGet());

        assertEquals(1, cache.get(12, 30, generate).get("generation"));
        clock.set(Duration.ofMinutes(5).toNanos() - 1);
        assertEquals(1, cache.get(12, 30, generate).get("generation"));
        assertEquals(2, cache.get(13, 30, generate).get("generation"));
        assertEquals(3, cache.get(12, 31, generate).get("generation"));

        clock.incrementAndGet();
        assertEquals(4, cache.get(12, 30, generate).get("generation"));
        assertEquals(2, cache.get(13, 30, generate).get("generation"));
    }

    @Test
    void concurrentCallsShareGenerationAndTemporaryFailure() throws Exception {
        var cache = new MatchExplanationCache(() -> 0L);
        var started = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var calls = new AtomicInteger();
        Supplier<Map<String, Object>> generate = () -> {
            calls.incrementAndGet();
            started.countDown();
            try {
                if (!release.await(5, TimeUnit.SECONDS)) throw new AssertionError("generation did not finish");
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new AssertionError(ex);
            }
            return Map.of("estado", "NO_DISPONIBLE");
        };

        try (var pool = Executors.newFixedThreadPool(2)) {
            var first = pool.submit(() -> cache.get(12, 30, generate));
            try {
                org.junit.jupiter.api.Assertions.assertTrue(started.await(5, TimeUnit.SECONDS));
                var second = pool.submit(() -> cache.get(12, 30, generate));
                release.countDown();
                assertEquals(first.get(5, TimeUnit.SECONDS), second.get(5, TimeUnit.SECONDS));
                assertEquals("NO_DISPONIBLE", cache.get(12, 30, generate).get("estado"));
                assertEquals(1, calls.get());
            } finally {
                release.countDown();
            }
        }
    }
}
