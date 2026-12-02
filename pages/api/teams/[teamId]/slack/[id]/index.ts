import type { NextApiRequest, NextApiResponse } from "next";

import prisma from "@/lib/prisma";
import {
  requireSlackAdmin,
  toPublicSlackWebhook,
  updateSlackWebhookSchema,
} from "@/lib/slack/api";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  const { teamId, id } = req.query as { teamId: string; id: string };
  const userId = await requireSlackAdmin(req, res, teamId);
  if (!userId) return;

  const existing = await prisma.slackWebhook.findFirst({
    where: { id, teamId },
    select: { id: true },
  });
  if (!existing) {
    return res.status(404).json({ error: "Slack channel not found" });
  }

  if (req.method === "PATCH") {
    // PATCH /api/teams/:teamId/slack/:id
    const parsed = updateSlackWebhookSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: parsed.error.issues[0]?.message ?? "Invalid input" });
    }
    const webhook = await prisma.slackWebhook.update({
      where: { id },
      data: {
        ...parsed.data,
        // A new URL starts with a clean delivery status.
        ...(parsed.data.url
          ? { lastError: null, lastErrorAt: null, lastSuccessAt: null }
          : {}),
      },
    });
    return res.status(200).json(toPublicSlackWebhook(webhook));
  }

  if (req.method === "DELETE") {
    // DELETE /api/teams/:teamId/slack/:id
    await prisma.slackWebhook.delete({ where: { id } });
    return res.status(204).end();
  }

  res.setHeader("Allow", ["PATCH", "DELETE"]);
  return res.status(405).json({ error: "Method not allowed" });
}
