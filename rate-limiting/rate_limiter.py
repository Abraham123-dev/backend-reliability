"""Token-bucket rate limiter (stdlib only).

Usage:
    limiter = TokenBucketLimiter(capacity=5, refill_per_second=1)
    if limiter.allow("user-123"):
        handle_request()
    else:
        return 429
"""
import time


class TokenBucketLimiter:
    def __init__(self, capacity: int, refill_per_second: float, clock=time.monotonic):
        self.capacity = capacity
        self.refill_per_second = refill_per_second
        self._clock = clock
        self._buckets: dict[str, tuple[float, float]] = {}  # key -> (tokens, last_seen)

    def allow(self, key: str) -> bool:
        now = self._clock()
        tokens, last_seen = self._buckets.get(key, (float(self.capacity), now))
        tokens = min(self.capacity, tokens + (now - last_seen) * self.refill_per_second)
        if tokens < 1:
            self._buckets[key] = (tokens, now)
            return False
        self._buckets[key] = (tokens - 1, now)
        return True


if __name__ == "__main__":
    limiter = TokenBucketLimiter(capacity=5, refill_per_second=1)
    for i in range(7):
        print(f"request {i + 1}: {'allowed' if limiter.allow('user-123') else 'rate limited'}")
