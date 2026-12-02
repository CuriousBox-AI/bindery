/** Events that can be posted to Slack (a subset of TeamNotificationType). */
export const SLACK_EVENTS = ["DOCUMENT_VIEW", "DATAROOM_VIEW"] as const;
export type SlackEvent = (typeof SLACK_EVENTS)[number];

export const SLACK_EVENT_LABELS: Record<SlackEvent, string> = {
  DOCUMENT_VIEW: "Document viewed",
  DATAROOM_VIEW: "Data room visited",
};
