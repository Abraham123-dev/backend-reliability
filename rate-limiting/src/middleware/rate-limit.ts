import type { NextFunction, Request, Response } from "express";

import { redis } from "../config/redis.js";
import { RateLimiter } from "../limiter/rate-limiter.js";
import type { TokenBucketConfig } from "../limiter/rate-limiter.js";

export interface RateLimitOptions {
  config: TokenBucketConfig;
  failOpen?: boolean;
  limiter?: RateLimiter;
}

type AuthedRequest = Request & { user?: { id?: unknown } };

function extractKey(req: Request): string {
  const apiKey = req.get("x-api-key")?.trim();
  if (apiKey) return `api-key:${apiKey}`;

  const userId = (req as AuthedRequest).user?.id;
  if (typeof userId === "string" && userId.trim()) return `user:${userId.trim()}`;

  // req.ip respects the trust proxy setting; do not read x-forwarded-for directly,
  // a client can forge it when the app is not behind a trusted proxy.
  if (req.ip) return `ip:${req.ip}`;
  return "ip:unknown";
}

export function createRateLimitMiddleware(options: RateLimitOptions) {
  const limiter = options.limiter ?? new RateLimiter(redis, options.config);
  const failOpen = options.failOpen ?? true;

  return async function rateLimit(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    let decision;
    try {
      decision = await limiter.consume(extractKey(req));
    } catch (error) {
      console.error("Rate limiter failed:", error);
      if (failOpen) {
        next();
        return;
      }
      res.status(503).json({ error: "Service unavailable" });
      return;
    }

    res.setHeader("RateLimit-Limit", String(options.config.capacity));
    res.setHeader("RateLimit-Remaining", String(decision.remainingTokens));

    if (!decision.allowed) {
      const retryAfterSeconds = Math.max(1, Math.ceil(decision.retryAfterMs / 1000));
      res.setHeader("Retry-After", String(retryAfterSeconds));
      res.status(429).json({ error: "Too many requests", retryAfterSeconds });
      return;
    }

    next();
  };
}

export default createRateLimitMiddleware;
