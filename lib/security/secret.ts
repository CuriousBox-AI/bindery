import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Constant-time comparison of a caller-provided secret against the expected
 * value. Fails closed: returns false when the expected secret is unset/empty
 * or when no value was provided.
 */
export function isValidSecret(
  provided: string | string[] | null | undefined,
  expected: string | null | undefined,
): boolean {
  if (!expected || typeof provided !== "string" || !provided) return false;

  // Hash both sides so lengths match and timingSafeEqual never throws.
  const a = createHash("sha256").update(provided).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}
