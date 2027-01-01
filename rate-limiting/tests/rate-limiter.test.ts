import assert from "node:assert/strict";
import { test } from "node:test";
import { consumeToken } from "../src/limiter/rate-limiter.js";

test("consumes a token from a full bucket", () => {
  const decision = consumeToken(
    { capacity: 5, refillRatePerSecond: 1 },
    { tokens: 5, lastRefillAtMs: 1000 },
    1000
  );

  assert.equal(decision.allowed, true);
  assert.deepEqual(decision.state, { tokens: 4, lastRefillAtMs: 1000 });
  assert.equal(decision.retryAfterMs, 0);
});

test("refills continuously and retains fractional tokens", () => {
  const config = { capacity: 3, refillRatePerSecond: 1.6 };
  const partialRefill = consumeToken(
    config,
    { tokens: 0, lastRefillAtMs: 0 },
    500
  );

  assert.equal(partialRefill.allowed, false);
  assert.equal(partialRefill.state.tokens, 0.8);
  assert.equal(partialRefill.retryAfterMs, 125);

  const enoughToConsume = consumeToken(config, partialRefill.state, 1000);
  assert.equal(enoughToConsume.allowed, true);
  assert.ok(Math.abs(enoughToConsume.state.tokens - 0.6) < Number.EPSILON * 4);
});

test("caps refilled tokens at bucket capacity", () => {
  const decision = consumeToken(
    { capacity: 5, refillRatePerSecond: 2 },
    { tokens: 4.5, lastRefillAtMs: 0 },
    500
  );

  assert.equal(decision.allowed, true);
  assert.equal(decision.state.tokens, 4);
});

test("clamps elapsed time to zero when the clock goes backwards", () => {
  const decision = consumeToken(
    { capacity: 5, refillRatePerSecond: 1 },
    { tokens: 0.25, lastRefillAtMs: 1000 },
    900
  );

  assert.equal(decision.allowed, false);
  assert.deepEqual(decision.state, { tokens: 0.25, lastRefillAtMs: 1000 });
  assert.equal(decision.retryAfterMs, 750);
});

test("rejects invalid bucket configuration", () => {
  assert.throws(
    () =>
      consumeToken(
        { capacity: 5, refillRatePerSecond: 0 },
        { tokens: 5, lastRefillAtMs: 0 },
        0
      ),
    RangeError
  );
});
