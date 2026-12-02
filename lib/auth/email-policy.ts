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
 * - BLOCKED_EMAILS: comma-separated emails or `@domain` entries that can never sign in.
 * - ALLOWED_SIGNUP_EMAILS: optional comma-separated emails or `@domain` entries.
 *   When set, only matching addresses can create a new account. Existing users
 *   and people with a pending team invitation can always sign in.
 */
export async function isEmailAllowedToSignIn(rawEmail: string): Promise<boolean> {
  const email = rawEmail.trim().toLowerCase();

  if (matches(email, parseList(process.env.BLOCKED_EMAILS))) return false;

  const allowList = parseList(process.env.ALLOWED_SIGNUP_EMAILS);
  if (allowList.length === 0 || matches(email, allowList)) return true;

  const [existingUser, invitation] = await Promise.all([
    prisma.user.findUnique({ where: { email }, select: { id: true } }),
    prisma.invitation.findFirst({ where: { email }, select: { email: true } }),
  ]);
  return !!existingUser || !!invitation;
}
