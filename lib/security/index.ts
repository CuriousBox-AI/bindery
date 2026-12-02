import { RateLimiter, ratelimit } from "@/lib/redis";

/** Named rate limiters for security-sensitive endpoints. */
export const rateLimiters = {
  /** sign-in attempts per IP */
  auth: ratelimit(10, "1 m"),
  /** login code verification per email */
  verifyCode: ratelimit(5, "1 m"),
  /** link access / visitor verification per IP */
  linkAccess: ratelimit(30, "1 m"),
} satisfies Record<string, RateLimiter>;

export async function checkRateLimit(limiter: RateLimiter, identifier: string) {
  return limiter.limit(identifier || "unknown");
}
