import assert from "node:assert/strict";
import { test } from "node:test";

import { createRateLimitMiddleware } from "../src/middleware/rate-limit.js";

const config = { capacity: 10, refillRatePerSecond: 1 };

function makeResponse() {
  const headers = new Map<string, string>();
  let statusCode = 0;
  let body: unknown;
  return {
    headers,
    get statusCode() {
      return statusCode;
    },
    get body() {
      return body;
    },
    setHeader(name: string, value: string) {
      headers.set(name, value);
    },
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  };
}

function makeRequest(headers: Record<string, string> = {}, ip = "203.0.113.1") {
  return {
    get: (name: string) => headers[name.toLowerCase()],
    ip,
  };
}

test("API key takes priority over IP", async () => {
  const seenKeys: string[] = [];
  const middleware = createRateLimitMiddleware({
    config,
    limiter: {
      consume: async (key: string) => {
        seenKeys.push(key);
        return { allowed: true, remainingTokens: 9, retryAfterMs: 0 };
      },
    } as never,
  });
  let nextCalled = false;
  await middleware(
    makeRequest({ "x-api-key": "key-123" }) as never,
    makeResponse() as never,
    () => {
      nextCalled = true;
    },
  );
  assert.deepEqual(seenKeys, ["api-key:key-123"]);
  assert.equal(nextCalled, true);
});

test("falls back to IP when there is no API key or user", async () => {
  const seenKeys: string[] = [];
  const middleware = createRateLimitMiddleware({
    config,
    limiter: {
      consume: async (key: string) => {
        seenKeys.push(key);
        return { allowed: true, remainingTokens: 9, retryAfterMs: 0 };
      },
    } as never,
  });
  await middleware(makeRequest() as never, makeResponse() as never, () => {});
  assert.deepEqual(seenKeys, ["ip:203.0.113.1"]);
});

test("allowed request sets limit headers and calls next", async () => {
  const middleware = createRateLimitMiddleware({
    config,
    limiter: {
      consume: async () => ({ allowed: true, remainingTokens: 7, retryAfterMs: 0 }),
    } as never,
  });
  const res = makeResponse();
  let nextCalled = false;
  await middleware(makeRequest() as never, res as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(res.headers.get("RateLimit-Limit"), "10");
  assert.equal(res.headers.get("RateLimit-Remaining"), "7");
  assert.equal(res.statusCode, 0);
});

test("blocked request returns 429 with Retry-After and does not call next", async () => {
  const middleware = createRateLimitMiddleware({
    config,
    limiter: {
      consume: async () => ({ allowed: false, remainingTokens: 0, retryAfterMs: 1500 }),
    } as never,
  });
  const res = makeResponse();
  let nextCalled = false;
  await middleware(makeRequest() as never, res as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 429);
  assert.equal(res.headers.get("Retry-After"), "2");
  assert.deepEqual(res.body, { error: "Too many requests", retryAfterSeconds: 2 });
});

test("limiter failure fails open by default", async () => {
  const middleware = createRateLimitMiddleware({
    config,
    limiter: {
      consume: async () => {
        throw new Error("redis down");
      },
    } as never,
  });
  let nextCalled = false;
  await middleware(makeRequest() as never, makeResponse() as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});

test("limiter failure returns 503 when failOpen is false", async () => {
  const middleware = createRateLimitMiddleware({
    config,
    failOpen: false,
    limiter: {
      consume: async () => {
        throw new Error("redis down");
      },
    } as never,
  });
  const res = makeResponse();
  let nextCalled = false;
  await middleware(makeRequest() as never, res as never, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 503);
});
