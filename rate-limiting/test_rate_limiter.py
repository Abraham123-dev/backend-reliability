from rate_limiter import TokenBucketLimiter


class FakeClock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def test_burst_then_blocked():
    clock = FakeClock()
    limiter = TokenBucketLimiter(capacity=3, refill_per_second=1, clock=clock)
    assert [limiter.allow("a") for _ in range(3)] == [True, True, True]
    assert limiter.allow("a") is False


def test_refill():
    clock = FakeClock()
    limiter = TokenBucketLimiter(capacity=2, refill_per_second=1, clock=clock)
    assert limiter.allow("a") and limiter.allow("a")
    assert limiter.allow("a") is False
    clock.now += 1
    assert limiter.allow("a") is True


def test_keys_are_isolated():
    clock = FakeClock()
    limiter = TokenBucketLimiter(capacity=1, refill_per_second=1, clock=clock)
    assert limiter.allow("a") is True
    assert limiter.allow("b") is True
