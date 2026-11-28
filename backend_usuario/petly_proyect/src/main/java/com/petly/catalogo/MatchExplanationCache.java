package com.petly.catalogo;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

final class MatchExplanationCache {
    private static final long TTL = Duration.ofMinutes(5).toNanos();
    private static final int MAX_COMPLETED = 2048;

    private final LongSupplier clock;
    private final Map<Key, CompletableFuture<Result>> entries = new LinkedHashMap<>();

    MatchExplanationCache(LongSupplier clock) {
        this.clock = clock;
    }

    Map<String, Object> get(long userId, long petId, Supplier<Map<String, Object>> generate) {
        var key = new Key(userId, petId);
        CompletableFuture<Result> pending;
        boolean generateHere;
        synchronized (entries) {
            pending = entries.get(key);
            if (pending != null) {
                var result = pending.getNow(null);
                if (result != null && clock.getAsLong() - result.createdAt() >= TTL) {
                    entries.remove(key);
                    pending = null;
                }
            }
            generateHere = pending == null;
            if (generateHere) {
                pending = new CompletableFuture<>();
                entries.put(key, pending);
            }
        }
        if (!generateHere) {
            return pending.join().response();
        }

        try {
            var response = generate.get();
            pending.complete(new Result(clock.getAsLong(), response));
            synchronized (entries) {
                long now = clock.getAsLong();
                entries.values().removeIf(entry -> {
                    var result = entry.getNow(null);
                    return result != null && now - result.createdAt() >= TTL;
                });
                int completed = (int) entries.values().stream().filter(CompletableFuture::isDone).count();
                var entriesIterator = entries.values().iterator();
                while (completed > MAX_COMPLETED && entriesIterator.hasNext()) {
                    if (entriesIterator.next().isDone()) {
                        entriesIterator.remove();
                        completed--;
                    }
                }
            }
            return response;
        } catch (RuntimeException | Error ex) {
            synchronized (entries) {
                entries.remove(key, pending);
                pending.completeExceptionally(ex);
            }
            throw ex;
        }
    }

    private record Key(long userId, long petId) {}
    private record Result(long createdAt, Map<String, Object> response) {}
}
