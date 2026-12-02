/**
 * Slack incoming webhooks (https://api.slack.com/messaging/webhooks).
 *
 * A self-hoster creates a small Slack app in their own workspace, turns on
 * "Incoming Webhooks", picks a channel and pastes the URL into Bindery. No
 * OAuth, no public callback URL: Bindery only ever posts out to Slack.
 */

const SLACK_WEBHOOK_RE =
  /^https:\/\/hooks\.slack\.com\/services\/[A-Z0-9]+\/[A-Z0-9]+\/[A-Za-z0-9]+$/;

/** Only real Slack webhook URLs are accepted, so this can't be used for SSRF. */
export function isSlackWebhookUrl(url: string): boolean {
  return SLACK_WEBHOOK_RE.test(url.trim());
}

/** Hide the secret part of the URL: https://hooks.slack.com/services/T…/B…/•••• */
export function maskSlackWebhookUrl(url: string): string {
  const parts = url.split("/");
  if (parts.length < 3) return "••••";
  const tail = parts[parts.length - 1];
  parts[parts.length - 1] = `••••${tail.slice(-4)}`;
  return parts.join("/");
}

/** Escape text for Slack mrkdwn (https://api.slack.com/reference/surfaces/formatting#escaping). */
export function escapeSlack(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export type SlackMessage = {
  /** Plain-text fallback, used in push notifications. */
  text: string;
  blocks?: unknown[];
};

export type SlackPostResult =
  | { ok: true }
  | {
      ok: false;
      /** true when retrying can't help (bad URL, deleted channel, revoked app). */
      permanent: boolean;
      status: number;
      error: string;
    };

/** Explain Slack's error codes in words an admin can act on. */
function describeSlackError(status: number, body: string): string {
  switch (body) {
    case "invalid_token":
    case "no_service":
    case "no_team":
      return "This webhook was removed or the Slack app was uninstalled. Create a new webhook in Slack.";
    case "channel_not_found":
    case "channel_is_archived":
      return "The Slack channel was deleted or archived.";
    case "action_prohibited":
      return "A Slack admin has restricted this webhook.";
    case "invalid_payload":
    case "no_text":
      return "Slack rejected the message format.";
  }
  if (status === 429) return "Slack rate limit reached; will retry.";
  return `Slack returned HTTP ${status}${body ? `: ${body.slice(0, 200)}` : ""}`;
}

export async function postToSlack(
  url: string,
  message: SlackMessage,
): Promise<SlackPostResult> {
  if (!isSlackWebhookUrl(url)) {
    return {
      ok: false,
      permanent: true,
      status: 0,
      error: "Not a Slack webhook URL.",
    };
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...message,
        unfurl_links: false,
        unfurl_media: false,
      }),
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch (error) {
    return {
      ok: false,
      permanent: false,
      status: 0,
      error: `Could not reach Slack: ${error instanceof Error ? error.message : String(error)}`,
    };
  }

  if (res.ok) return { ok: true };

  const body = (await res.text().catch(() => "")).trim();
  const permanent =
    res.status !== 429 && res.status >= 400 && res.status < 500;
  return {
    ok: false,
    permanent,
    status: res.status,
    error: describeSlackError(res.status, body),
  };
}
