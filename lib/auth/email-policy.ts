import prisma from "@/lib/prisma";

/** Parse a comma-separated env list into normalized entries. */
function parseList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

function matches(email: string, entries: string[]): boolean {
  const domain = email.split("@")[1] ?? "";
  return entries.some((entry) =>
    entry.startsWith("@") ? domain === entry.slice(1) : email === entry,
  );
}

/**
 * Decide whether an email may sign in.
 *
 * Sign-up is invite-only by default: the very first account can be created
 * freely (it becomes the owner of the instance), after which new accounts
 * can only be created by people who have a pending team invitation.
 *
 * - BLOCKED_EMAILS: comma-separated emails or `@domain` entries that can never sign in.
 * - ALLOWED_SIGNUP_EMAILS: comma-separated emails or `@domain` entries that may
 *   always create an account, in addition to invited people.
 * - OPEN_SIGNUP=true: let anyone create an account (not recommended for
 *   instances reachable from the internet).
 *
 * Existing users can always sign in.
 */
export async function isEmailAllowedToSignIn(rawEmail: string): Promise<boolean> {
  const email = rawEmail.trim().toLowerCase();

  if (matches(email, parseList(process.env.BLOCKED_EMAILS))) return false;
  if (process.env.OPEN_SIGNUP === "true") return true;
  if (matches(email, parseList(process.env.ALLOWED_SIGNUP_EMAILS))) return true;

  const [existingUser, invitation, userCount] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.invitation.findFirst({ where: { email }, select: { email: true } }),
    prisma.user.count(),
  ]);

  // First account on a fresh instance.
  if (userCount === 0) return true;

  return !!existingUser || !!invitation;
}
