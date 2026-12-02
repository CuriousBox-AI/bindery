import type { NextApiRequest, NextApiResponse } from "next";

import prisma from "@/lib/prisma";
import {
  createSlackWebhookSchema,
  requireSlackAdmin,
  toPublicSlackWebhook,
} from "@/lib/slack/api";

const MAX_WEBHOOKS_PER_TEAM = 20;

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const { teamId } = req.query as { teamId: string };
  const userId = await requireSlackAdmin(req, res, teamId);
  if (!userId) return;

  if (req.method === "GET") {
    // GET /api/teams/:teamId/slack
    const webhooks = await prisma.slackWebhook.findMany({
      where: { teamId },
      orderBy: { createdAt: "asc" },
    });
    return res.status(200).json(webhooks.map(toPublicSlackWebhook));
  }

  if (req.method === "POST") {
    // POST /api/teams/:teamId/slack
    const parsed = createSlackWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    }

    const count = await prisma.slackWebhook.count({ where: { teamId } });
    if (count >= MAX_WEBHOOKS_PER_TEAM) {
      return res
        .status(400)
        .json({ error: `A team can have up to ${MAX_WEBHOOKS_PER_TEAM} Slack channels` });
    }

    const webhook = await prisma.slackWebhook.create({
      data: { ...parsed.data, teamId, createdById: userId },
    });
    return res.status(201).json(toPublicSlackWebhook(webhook));
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ error: "Method not allowed" });
}
