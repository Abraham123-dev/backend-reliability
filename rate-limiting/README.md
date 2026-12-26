# Rate Limiting

Small, dependency-free token-bucket rate limiter in Python.

## How it works

- Each key (e.g. a user id or IP) gets a bucket with a fixed capacity.
- Tokens refill at a steady rate.
- A request costs 1 token. No tokens left = request is rejected (HTTP 429 in a real API).
- This protects a backend from bursts and abusive clients without blocking normal use.

## Run the demo

```bash
python rate_limiter.py
```

## Files

- `rate_limiter.py` — `TokenBucketLimiter` + a small demo
- `test_rate_limiter.py` — checks burst limit, refill, and per-key isolation
