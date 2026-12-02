import { RateLimiter, ratelimit, redis } from "@/lib/redis";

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

/* ------------------------------------------------------------------ */
/* Per-identifier OTP attempt limit                                    */
/* ------------------------------------------------------------------ */

/** Wrong guesses allowed against a single issued OTP code. */
export const MAX_OTP_ATTEMPTS = 5;
// Matches the 10 minute lifetime of an issued OTP code.
const OTP_ATTEMPTS_TTL_SECONDS = 10 * 60;

const otpAttemptsKey = (linkId: string, email: string) =>
  `otp-attempts:${linkId}:${email}`;

/** Returns true when the identifier has used up its OTP attempts. */
export async function isOtpAttemptLimitReached(linkId: string, email: string) {
  try {
    const attempts = Number(
      (await redis.get<number>(otpAttemptsKey(linkId, email))) ?? 0,
    );
    return attempts >= MAX_OTP_ATTEMPTS;
  } catch (error) {
    console.error("OTP attempt counter error", error);
    return false;
  }
}

/** Records a wrong OTP guess; returns true when the limit is now reached. */
export async function recordFailedOtpAttempt(linkId: string, email: string) {
  const key = otpAttemptsKey(linkId, email);
  try {
    const attempts = await redis.incr(key);
    if (attempts === 1) await redis.expire(key, OTP_ATTEMPTS_TTL_SECONDS);
    return attempts >= MAX_OTP_ATTEMPTS;
  } catch (error) {
    console.error("OTP attempt counter error", error);
    return false;
  }
}

/** Clears the counter on successful verification or when a new code is issued. */
export async function resetOtpAttempts(linkId: string, email: string) {
  try {
    await redis.del(otpAttemptsKey(linkId, email));
  } catch (error) {
    console.error("OTP attempt counter error", error);
  }
}
