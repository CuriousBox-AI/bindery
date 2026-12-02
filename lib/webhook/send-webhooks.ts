import { Webhook } from "@prisma/client";

import { recordWebhookEvent } from "@/lib/analytics-store";
import { isPublicOutboundUrl } from "@/lib/security/ssrf";

import { createWebhookSignature } from "./signature";
import { prepareWebhookPayload } from "./transform";
import { EventDataProps, WebhookPayload, WebhookTrigger } from "./types";

// Strip path, query, and credentials from a URL so logs never expose
// secrets embedded in webhook endpoints (tokens in path/query, basic auth, etc.).
const redactUrl = (url: string): string => {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch {
    return "[invalid-url]";
  }
};

// Send webhooks to multiple webhooks
export const sendWebhooks = async ({
  webhooks,
  trigger,
  data,
}: {
  webhooks: Pick<Webhook, "pId" | "url" | "secret">[];
  trigger: WebhookTrigger;
  data: EventDataProps;
}) => {
  if (webhooks.length === 0) {
    return;
  }

  const payload = prepareWebhookPayload(trigger, data);

  // Use allSettled so a failing endpoint doesn't block delivery to the rest.
  await Promise.allSettled(
    webhooks.map((webhook) => deliverWebhook({ webhook, payload })),
  );
};

const WEBHOOK_TIMEOUT_MS = 10_000;
const MAX_LOGGED_BODY = 10_000;

// POST the event to the endpoint and record the delivery result.
const deliverWebhook = async ({
  webhook,
  payload,
}: {
  webhook: Pick<Webhook, "pId" | "url" | "secret">;
  payload: WebhookPayload;
}) => {
  const signature = await createWebhookSignature(webhook.secret, payload);
  const requestBody = JSON.stringify(payload);

  let status = 503;
  let responseBody = "";
  try {
    // Re-check at send time: DNS may now resolve to an internal address.
    if (!(await isPublicOutboundUrl(webhook.url))) {
      throw new Error("Webhook URL does not resolve to a public host");
    }
    const response = await fetch(webhook.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bindery-Signature": signature,
      },
      body: requestBody,
      redirect: "manual",
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
    status = response.status;
    responseBody = (await response.text()).slice(0, MAX_LOGGED_BODY);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    responseBody = message;
    console.error(
      `Failed to deliver webhook ${webhook.pId} to ${redactUrl(webhook.url)}: ${message}`,
    );
  }

  await recordWebhookEvent({
    url: webhook.url,
    event: payload.event,
    event_id: payload.id,
    http_status: status,
    webhook_id: webhook.pId,
    request_body: requestBody,
    response_body: responseBody,
    message_id: payload.id,
  }).catch((error) =>
    console.error("Failed to record webhook event", error),
  );
};
