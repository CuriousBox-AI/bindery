import type { NextApiRequest, NextApiResponse } from "next";

import { authOptions } from "@/pages/api/auth/[...nextauth]";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import prisma from "@/lib/prisma";
import type { CustomUser } from "@/lib/types";

import { SLACK_EVENTS } from "./events";
import { isSlackWebhookUrl, maskSlackWebhookUrl } from "./webhook";

/** Slack settings are admin/manager-only, like webhooks. Returns the user id or null after responding. */
export async function requireSlackAdmin(
  req: NextApiRequest,
  res: NextApiResponse,
  teamId: string,
): Promise<string | null> {
  const session = await getServerSession(req, res, authOptions);
  if (!session) {
    res.status(401).json({ error: "Unauthorized" });
    return null;
  }
  const userId = (session.user as CustomUser).id;
  const userTeam = await prisma.userTeam.findUnique({
    where: { userId_teamId: { userId, teamId } },
    select: { role: true, status: true },
  });
  if (!userTeam || userTeam.status !== "ACTIVE") {
    res.status(404).json({ error: "Team not found" });
    return null;
  }
  if (userTeam.role !== "ADMIN" && userTeam.role !== "MANAGER") {
    res.status(403).json({ error: "Only admins and managers can manage Slack" });
    return null;
  }
  return userId;
}

const url = z
  .string()
  .trim()
  .refine(isSlackWebhookUrl, {
    message:
      "Paste a Slack incoming webhook URL (https://hooks.slack.com/services/…)",
  });
const name = z.string().trim().min(1, "Name is required").max(80);
const events = z.array(z.enum(SLACK_EVENTS)).max(SLACK_EVENTS.length);

export const createSlackWebhookSchema = z.object({ name, url, events });
export const updateSlackWebhookSchema = z
  .object({ name, url, events, enabled: z.boolean() })
  .partial();

/** What the browser sees: never the full URL. */
export function toPublicSlackWebhook(webhook: {
  id: string;
  name: string;
  url: string;
  events: string[];
  enabled: boolean;
  lastSuccessAt: Date | null;
  lastErrorAt: Date | null;
  lastError: string | null;
  createdAt: Date;
}) {
  const { url, ...rest } = webhook;
  return { ...rest, maskedUrl: maskSlackWebhookUrl(url) };
}
