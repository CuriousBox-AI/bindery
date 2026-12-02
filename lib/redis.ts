import IORedis, { type RedisOptions } from "ioredis";

/**
 * Thin Redis client over ioredis, connecting to the REDIS_URL of a
 * self-hosted Redis.
 *
 * It exposes a small, promise-based API with option objects (`{ ex, px,
 * pxat, nx }`, `{ score, member }`, `{ byScore, rev }`) and transparently
 * decodes JSON values on read, which is the calling convention used
 * throughout the codebase.
 */

type SetOptions = {
  /** expire in seconds */
  ex?: number;
  /** expire in milliseconds */
  px?: number;
  /** expire at unix time (ms) */
  pxat?: number;
  /** only set if key does not exist */
  nx?: boolean;
};

type ZRangeOptions = { byScore?: boolean; rev?: boolean };

function decode<T>(value: string | null): T | null {
  if (value === null) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return value as unknown as T;
  }
}

function encode(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

function setArgs(opts?: SetOptions): (string | number)[] {
  const args: (string | number)[] = [];
  if (!opts) return args;
  if (opts.ex !== undefined) args.push("EX", opts.ex);
  else if (opts.px !== undefined) args.push("PX", opts.px);
  else if (opts.pxat !== undefined) args.push("PXAT", Math.floor(opts.pxat));
  if (opts.nx) args.push("NX");
  return args;
}

class Pipeline {
  constructor(private p: ReturnType<IORedis["pipeline"]>) {}
  set(key: string, value: unknown, opts?: SetOptions) {
    (this.p as any).set(key, encode(value), ...setArgs(opts));
    return this;
  }
  del(...keys: string[]) {
    this.p.del(...keys);
    return this;
  }
  expire(key: string, seconds: number) {
    this.p.expire(key, seconds);
    return this;
  }
  rpush(key: string, ...values: unknown[]) {
    this.p.rpush(key, ...values.map(encode));
    return this;
  }
  sadd(key: string, ...members: unknown[]) {
    this.p.sadd(key, ...members.map(encode));
    return this;
  }
  srem(key: string, ...members: unknown[]) {
    this.p.srem(key, ...members.map(encode));
    return this;
  }
  hset(key: string, values: Record<string, unknown>) {
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) flat[k] = encode(v);
    this.p.hset(key, flat);
    return this;
  }
  hincrby(key: string, field: string, by: number) {
    this.p.hincrby(key, field, by);
    return this;
  }
  incr(key: string) {
    this.p.incr(key);
    return this;
  }
  async exec(): Promise<unknown[]> {
    const results = (await this.p.exec()) ?? [];
    return results.map(([err, value]) => {
      if (err) throw err;
      return value;
    });
  }
}

export class RedisClient {
  readonly raw: IORedis;

  constructor(url: string, options: RedisOptions = {}) {
    this.raw = new IORedis(url, {
      maxRetriesPerRequest: 3,
      lazyConnect: true,
      ...options,
    });
  }

  async get<T = string>(key: string): Promise<T | null> {
    return decode<T>(await this.raw.get(key));
  }

  async getdel<T = string>(key: string): Promise<T | null> {
    return decode<T>(await this.raw.getdel(key));
  }

  /** Returns "OK" on success, null when NX prevented the write. */
  async set(key: string, value: unknown, opts?: SetOptions) {
    return (this.raw as any).set(key, encode(value), ...setArgs(opts)) as Promise<
      "OK" | null
    >;
  }

  async setex(key: string, seconds: number, value: unknown) {
    return this.raw.setex(key, seconds, encode(value));
  }

  async del(...keys: string[]) {
    if (keys.length === 0) return 0;
    return this.raw.del(...keys);
  }

  async exists(...keys: string[]) {
    return this.raw.exists(...keys);
  }

  async expire(key: string, seconds: number) {
    return this.raw.expire(key, seconds);
  }

  async incr(key: string) {
    return this.raw.incr(key);
  }

  async ttl(key: string) {
    return this.raw.ttl(key);
  }

  async zadd(
    key: string,
    ...entries: { score: number; member: unknown }[]
  ): Promise<number> {
    const args: (string | number)[] = [];
    for (const { score, member } of entries) args.push(score, encode(member));
    return this.raw.zadd(key, ...args);
  }

  async zrem(key: string, ...members: unknown[]) {
    return this.raw.zrem(key, ...members.map(encode));
  }

  async zrange<T = string>(
    key: string,
    start: number | string,
    stop: number | string,
    opts: ZRangeOptions = {},
  ): Promise<T[]> {
    let values: string[];
    if (opts.byScore) {
      values = opts.rev
        ? await this.raw.zrevrangebyscore(key, stop, start)
        : await this.raw.zrangebyscore(key, start, stop);
    } else {
      values = opts.rev
        ? await this.raw.zrevrange(key, Number(start), Number(stop))
        : await this.raw.zrange(key, Number(start), Number(stop));
    }
    return values.map((v) => decode<T>(v) as T);
  }

  async sadd(key: string, ...members: unknown[]) {
    return this.raw.sadd(key, ...members.map(encode));
  }

  async srem(key: string, ...members: unknown[]) {
    return this.raw.srem(key, ...members.map(encode));
  }

  async smembers<T = string>(key: string): Promise<T[]> {
    return (await this.raw.smembers(key)).map((v) => decode<T>(v) as T);
  }

  async sismember(key: string, member: unknown) {
    return this.raw.sismember(key, encode(member));
  }

  async rpush(key: string, ...values: unknown[]) {
    return this.raw.rpush(key, ...values.map(encode));
  }

  async lrange<T = string>(key: string, start: number, stop: number) {
    return (await this.raw.lrange(key, start, stop)).map(
      (v) => decode<T>(v) as T,
    );
  }

  async hset(key: string, values: Record<string, unknown>) {
    const flat: Record<string, string> = {};
    for (const [k, v] of Object.entries(values)) flat[k] = encode(v);
    return this.raw.hset(key, flat);
  }

  async hgetall<T = Record<string, string>>(key: string): Promise<T | null> {
    const result = await this.raw.hgetall(key);
    return Object.keys(result).length ? (result as T) : null;
  }

  async hincrby(key: string, field: string, by: number) {
    return this.raw.hincrby(key, field, by);
  }

  pipeline() {
    return new Pipeline(this.raw.pipeline());
  }
}

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

// Reuse connections across hot reloads in development.
const globalForRedis = globalThis as unknown as { __redis?: RedisClient };

export const redis: RedisClient =
  globalForRedis.__redis ?? new RedisClient(REDIS_URL);
if (process.env.NODE_ENV !== "production") globalForRedis.__redis = redis;

/** tus upload locks share the main Redis instance. */
export const lockerRedisClient = redis;

/* ------------------------------------------------------------------ */
/* Rate limiting                                                       */
/* ------------------------------------------------------------------ */

type Duration = `${number} ${"ms" | "s" | "m" | "h" | "d"}`;

function durationToMs(duration: Duration): number {
  const [amount, unit] = duration.split(" ") as [string, string];
  const n = Number(amount);
  const factor = { ms: 1, s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[
    unit as "ms" | "s" | "m" | "h" | "d"
  ];
  return n * factor;
}

// Sliding-window log in a sorted set: drop expired entries, add this
// request, count, and (re)set the TTL — atomically.
const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, 0, now - window)
local count = redis.call('ZCARD', key)
if count < limit then
  redis.call('ZADD', key, now, member)
  count = count + 1
  redis.call('PEXPIRE', key, window)
  return {1, limit - count}
end
redis.call('PEXPIRE', key, window)
return {0, 0}
`;

export type RateLimitResult = {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
};

export class RateLimiter {
  constructor(
    private limitCount: number,
    private windowMs: number,
    private prefix = "ratelimit",
  ) {}

  async limit(identifier: string): Promise<RateLimitResult> {
    const now = Date.now();
    const key = `${this.prefix}:${this.limitCount}:${this.windowMs}:${identifier}`;
    const member = `${now}-${Math.random().toString(36).slice(2)}`;
    try {
      const [ok, remaining] = (await redis.raw.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        now,
        this.windowMs,
        this.limitCount,
        member,
      )) as [number, number];
      return {
        success: ok === 1,
        limit: this.limitCount,
        remaining,
        reset: now + this.windowMs,
      };
    } catch (error) {
      // Fail open: a Redis outage must not lock everyone out.
      console.error("Rate limiter error", error);
      return {
        success: true,
        limit: this.limitCount,
        remaining: this.limitCount,
        reset: now + this.windowMs,
      };
    }
  }
}

/** Sliding-window rate limiter, e.g. `ratelimit(10, "1 m").limit(ip)`. */
export const ratelimit = (requests: number = 10, window: Duration = "10 s") =>
  new RateLimiter(requests, durationToMs(window));
