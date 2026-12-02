import type { NextApiRequest, NextApiResponse } from "next";

import prisma from "@/lib/prisma";
import { requireSlackAdmin } from "@/lib/slack/api";
import { buildTestMessage } from "@/lib/slack/messages";
import { postToSlack } from "@/lib/slack/webhook";

/** POST /api/teams/:teamId/slack/:id/test: post a test message right away. */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ error: "Method not allowed" });
  }

  const { teamId, id } = req.query as { teamId: string; id: string };
  const userId = await requireSlackAdmin(req, res, teamId);
  if (!userId) return;

  const webhook = await prisma.slackWebhook.findFirst({
    where: { id, teamId },
    select: { id: true, name: true, url: true },
  });
  if (!webhook) {
    return res.status(404).json({ error: "Slack channel not found" });
  }

  const result = await postToSlack(webhook.url, buildTestMessage(webhook.name));
  await prisma.slackWebhook.update({
    where: { id },
    data: result.ok
      ? { lastSuccessAt: new Date(), lastError: null, lastErrorAt: null }
      : { lastError: result.error, lastErrorAt: new Date() },
  });

  if (!result.ok) {
    return res.status(502).json({ error: result.error });
  }
  return res.status(200).json({ ok: true });
}
