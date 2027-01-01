import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import { Redis } from "ioredis";
import { RateLimiter } from "../src/limiter/rate-limiter.js";

const redis = new Redis(process.env.REDIS_URL ?? "redis://127.0.0.1:6379", {
  lazyConnect: true,
  maxRetriesPerRequest: 1,
});

before(async () => {
  await redis.connect();
});

after(async () => {
  await redis.quit();
});

test("stores bucket state independently for each key", async () => {
  const limiter = new RateLimiter(redis, {
    capacity: 2,
    refillRatePerSecond: 0.000001,
  });
  const firstKey = `test:${randomUUID()}`;
  const secondKey = `test:${randomUUID()}`;

  try {
    assert.deepEqual(await limiter.consume(firstKey), {
      allowed: true,
      remainingTokens: 1,
      retryAfterMs: 0,
    });
    assert.deepEqual(await limiter.consume(firstKey), {
      allowed: true,
      remainingTokens: 0,
      retryAfterMs: 0,
    });
    assert.equal((await limiter.consume(firstKey)).allowed, false);
    assert.deepEqual(await limiter.consume(secondKey), {
      allowed: true,
      remainingTokens: 1,
      retryAfterMs: 0,
    });
  } finally {
    await redis.del(`rate-limit:${firstKey}`, `rate-limit:${secondKey}`);
  }
});

test("atomically limits concurrent requests to bucket capacity", async () => {
  const capacity = 8;
  const limiter = new RateLimiter(redis, {
    capacity,
    refillRatePerSecond: 0.000001,
  });
  const key = `test:${randomUUID()}`;

  try {
    const decisions = await Promise.all(
      Array.from({ length: 40 }, () => limiter.consume(key))
    );
    assert.equal(decisions.filter((decision) => decision.allowed).length, capacity);
    assert.equal(decisions.filter((decision) => !decision.allowed).length, 32);
  } finally {
    await redis.del(`rate-limit:${key}`);
  }
});

test("rejects an empty Redis bucket key", async () => {
  const limiter = new RateLimiter(redis, {
    capacity: 2,
    refillRatePerSecond: 1,
  });

  await assert.rejects(limiter.consume("  "), TypeError);
});
