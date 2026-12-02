import { UnrecoverableError } from "bullmq";

import prisma from "@/lib/prisma";
import { postToSlack, type SlackMessage } from "@/lib/slack/webhook";

import type { JobContext } from "./context";

export type SlackNotificationPayload = {
  slackWebhookId: string;
  message: SlackMessage;
};

/** Post one message to one Slack webhook, recording the outcome on the row. */
export async function sendSlackNotification(
  { slackWebhookId, message }: SlackNotificationPayload,
  ctx: JobContext,
) {
  const webhook = await prisma.slackWebhook.findUnique({
    where: { id: slackWebhookId },
    select: { url: true, enabled: true },
  });
  // Removed or switched off since the job was queued.
  if (!webhook || !webhook.enabled) return { skipped: true };

  const result = await postToSlack(webhook.url, message);

  if (result.ok) {
    await prisma.slackWebhook.update({
      where: { id: slackWebhookId },
      data: { lastSuccessAt: new Date(), lastError: null, lastErrorAt: null },
    });
    return { sent: true };
  }

  await prisma.slackWebhook.update({
    where: { id: slackWebhookId },
    data: { lastError: result.error, lastErrorAt: new Date() },
  });
  ctx.log(`Slack delivery failed: ${result.error}`, { status: result.status });

  // Bad URL, deleted channel, uninstalled app: retrying won't help.
  if (result.permanent) throw new UnrecoverableError(result.error);
  throw new Error(result.error);
}
