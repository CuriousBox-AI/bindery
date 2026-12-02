import { NextApiRequest, NextApiResponse } from "next";

import NextAuth, { type NextAuthOptions } from "next-auth";

import { identifyUser, trackAnalytics } from "@/lib/analytics";
import { authOptions } from "@/lib/auth/auth-options";
import { isEmailAllowedToSignIn } from "@/lib/auth/email-policy";
import { checkRateLimit, rateLimiters } from "@/lib/security";
import { log } from "@/lib/utils";
import { getIpAddress } from "@/lib/utils/ip";

export { authOptions } from "@/lib/auth/auth-options";

export const config = {
  maxDuration: 180,
};

const getAuthOptions = (req: NextApiRequest): NextAuthOptions => ({
  ...authOptions,
  callbacks: {
    ...authOptions.callbacks,
    signIn: async ({ user }) => {
      if (!user.email || !(await isEmailAllowedToSignIn(user.email))) {
        await trackAnalytics({
          event: "User Sign In Attempted",
          email: user.email ?? undefined,
          userId: user.id,
        });
        return false;
      }

      const clientIP = getIpAddress(req.headers);
      const rateLimitResult = await checkRateLimit(rateLimiters.auth, clientIP);
      if (!rateLimitResult.success) {
        log({
          message: `Rate limit exceeded for IP ${clientIP} during signin attempt`,
          type: "error",
        });
        return false;
      }

      return true;
    },
  },
  events: {
    ...authOptions.events,
    signIn: async (message) => {
      await Promise.allSettled([
        identifyUser(message.user.email ?? message.user.id),
        trackAnalytics({
          event: "User Signed In",
          email: message.user.email,
        }),
      ]);
    },
  },
});

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  return NextAuth(req, res, getAuthOptions(req));
}
