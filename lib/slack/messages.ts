import { escapeSlack, type SlackMessage } from "./webhook";

const baseUrl = () =>
  (process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXTAUTH_URL || "").replace(
    /\/$/,
    "",
  );

/** "jane@acme.com viewed Q3 deck.pdf" with location and link underneath. */
export function buildViewMessage({
  kind,
  itemId,
  itemName,
  viewerEmail,
  linkName,
  locationString,
}: {
  kind: "document" | "dataroom";
  itemId: string;
  itemName: string;
  viewerEmail: string | null;
  linkName: string;
  locationString?: string;
}): SlackMessage {
  const who = viewerEmail ? escapeSlack(viewerEmail) : "Someone";
  const path =
    kind === "document" ? `/documents/${itemId}` : `/datarooms/${itemId}`;
  const base = baseUrl();
  const verb = kind === "document" ? "viewed" : "visited the data room";
  // Link text is escaped; "|" would end the label early, so swap it out.
  const name = escapeSlack(itemName).replace(/\|/g, "¦");

  const details = [
    locationString ? `📍 ${escapeSlack(locationString)}` : null,
    `🔗 ${escapeSlack(linkName)}`,
  ].filter(Boolean);

  return {
    text: escapeSlack(`${viewerEmail ?? "Someone"} ${verb} ${itemName}`),
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `${kind === "document" ? "📄" : "🗂️"} *${who}* ${verb} *${base ? `<${base}${path}|${name}>` : name}*`,
        },
      },
      {
        type: "context",
        elements: [{ type: "mrkdwn", text: details.join("   ·   ") }],
      },
    ],
  };
}

export function buildTestMessage(webhookName: string): SlackMessage {
  const url = baseUrl();
  return {
    text: "Bindery is connected to this channel.",
    blocks: [
      {
        type: "section",
        text: {
          type: "mrkdwn",
          text: `✅ *Bindery is connected.* Notifications for “${escapeSlack(webhookName)}” will be posted here.`,
        },
      },
      ...(url
        ? [
            {
              type: "context",
              elements: [{ type: "mrkdwn", text: `<${url}|${escapeSlack(url.replace(/^https?:\/\//, ""))}>` }],
            },
          ]
        : []),
    ],
  };
}
