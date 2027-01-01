-- an atomic lua script for implementing a token bucket rate limiter in Redis

local capacity = tonumber(ARGV[1])
local refill_rate = tonumber(ARGV[2])

if not capacity or capacity <= 0 or not refill_rate or refill_rate <= 0 then
  return redis.error_reply("invalid token bucket configuration")
end

local time = redis.call("TIME")
local now_ms = (tonumber(time[1]) * 1000) + math.floor(tonumber(time[2]) / 1000)
local stored_tokens = redis.call("HGET", KEYS[1], "tokens")
local stored_refill_time = redis.call("HGET", KEYS[1], "last_refill_ms")

local tokens
local last_refill_ms
if not stored_tokens and not stored_refill_time then
  tokens = capacity
  last_refill_ms = now_ms
elseif not stored_tokens or not stored_refill_time then
  return redis.error_reply("invalid token bucket state")
else
  tokens = tonumber(stored_tokens)
  last_refill_ms = tonumber(stored_refill_time)
  if not tokens or not last_refill_ms or tokens < 0 then
    return redis.error_reply("invalid token bucket state")
  end
end

local effective_now_ms = math.max(now_ms, last_refill_ms)
local elapsed_ms = math.max(0, effective_now_ms - last_refill_ms)
tokens = math.min(capacity, tokens + (elapsed_ms * refill_rate / 1000))

local allowed = 0
local retry_after_ms = 0
if tokens >= 1 then
  tokens = tokens - 1
  allowed = 1
else
  retry_after_ms = math.ceil((1 - tokens) / refill_rate * 1000)
end

redis.call("HSET", KEYS[1], "tokens", tokens, "last_refill_ms", effective_now_ms)
redis.call("PEXPIRE", KEYS[1], math.max(1, math.ceil(capacity / refill_rate * 1000)))

return { allowed, tokens, retry_after_ms }
