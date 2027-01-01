import { readFileSync } from "node:fs";
import type { Redis } from "ioredis";

export interface TokenBucketConfig {
  capacity: number;
  refillRatePerSecond: number;
}

export interface TokenBucketState {
  tokens: number;
  lastRefillAtMs: number;
}

export interface TokenBucketDecision {
  allowed: boolean;
  state: TokenBucketState;
  retryAfterMs: number;
}

export interface RedisTokenBucketDecision {
  allowed: boolean;
  remainingTokens: number;
  retryAfterMs: number;
}

const tokenBucketScript = readFileSync(
  new URL("./token-bucket.lua", import.meta.url),
  "utf8"
);

function validateConfig(config: TokenBucketConfig): void {
  if (!Number.isFinite(config.capacity) || config.capacity <= 0) {
    throw new RangeError("Token bucket capacity must be a positive finite number");
  }
  if (!Number.isFinite(config.refillRatePerSecond) || config.refillRatePerSecond <= 0) {
    throw new RangeError("Token refill rate must be a positive finite number");
  }

}

export function consumeToken(
  config: TokenBucketConfig,
  state: TokenBucketState,
  nowMs: number
): TokenBucketDecision {
  validateConfig(config);
  if (!Number.isFinite(state.tokens) || state.tokens < 0 || state.tokens > config.capacity) {
    throw new RangeError("Token count must be finite and between zero and capacity");
  }
  if (!Number.isFinite(state.lastRefillAtMs) || !Number.isFinite(nowMs)) {
    throw new RangeError("Bucket timestamps must be finite numbers");
  }

  const elapsedMs = Math.max(0, nowMs - state.lastRefillAtMs);
  const refilledTokens = Math.min(
    config.capacity,
    state.tokens + (elapsedMs * config.refillRatePerSecond) / 1000
  );
  const lastRefillAtMs = Math.max(state.lastRefillAtMs, nowMs);

  if (refilledTokens >= 1) {
    return {
      allowed: true,
      state: {
        tokens: refilledTokens - 1,
        lastRefillAtMs,
      },
      retryAfterMs: 0,
    };
  }

  return {
    allowed: false,
    state: {
      tokens: refilledTokens,
      lastRefillAtMs,
    },
    retryAfterMs: Math.ceil(
      ((1 - refilledTokens) / config.refillRatePerSecond) * 1000
    ),
  };
}

export class RateLimiter {
  constructor(
    private readonly redis: Redis,
    private readonly config: TokenBucketConfig
  ) {
    validateConfig(config);
    const expiryMs = (config.capacity / config.refillRatePerSecond) * 1000;
    if (!Number.isSafeInteger(Math.ceil(expiryMs))) {
      throw new RangeError("Token bucket full-refill duration must fit in a safe integer");
    }
  }

  async consume(key: string): Promise<RedisTokenBucketDecision> {
    if (!key.trim()) {
      throw new TypeError("Rate limit key must not be empty");
    }

    const reply = await this.redis.eval(
      tokenBucketScript,
      1,
      `rate-limit:${key}`,
      String(this.config.capacity),
      String(this.config.refillRatePerSecond)
    );

    if (!Array.isArray(reply) || reply.length !== 3) {
      throw new TypeError("Redis returned an invalid token bucket response");
    }

    const [allowed, remainingTokens, retryAfterMs] = reply.map(Number);
    if (
      !Number.isFinite(allowed) ||
      !Number.isFinite(remainingTokens) ||
      !Number.isFinite(retryAfterMs) ||
      (allowed !== 0 && allowed !== 1) ||
      remainingTokens < 0 ||
      remainingTokens > this.config.capacity ||
      retryAfterMs < 0
    ) {
      throw new TypeError("Redis returned invalid token bucket values");
    }

    return {
      allowed: allowed === 1,
      remainingTokens,
      retryAfterMs,
    };
  }
}
