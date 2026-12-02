import { enqueue } from "@/lib/jobs/enqueue";
import prisma from "@/lib/prisma";
import { log } from "@/lib/utils";

import type { SlackEvent } from "./events";
import type { SlackMessage } from "./webhook";

/**
 * Queue a Slack message for every enabled webhook of the team that is
 * subscribed to this event. One job per webhook, so a retry for one channel
 * never re-posts to another. Never throws.
 */
export async function notifySlack({
  teamId,
  event,
  message,
}: {
  teamId: string;
  event: SlackEvent;
  message: SlackMessage;
}): Promise<void> {
  try {
    const webhooks = await prisma.slackWebhook.findMany({
      where: { teamId, enabled: true, events: { has: event } },
      select: { id: true },
    });
    await Promise.all(
      webhooks.map((webhook) =>
        enqueue(
          "slack-notification",
          { slackWebhookId: webhook.id, message },
          { attempts: 5 },
        ),
      ),
    );
  } catch (error) {
    log({
      message: `Failed to queue Slack notification for team ${teamId}: ${error}`,
      type: "error",
    });
  }
}
