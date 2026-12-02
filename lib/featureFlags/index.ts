export type BetaFeatures =
  | "tokens"
  | "incomingWebhooks"
  | "roomChangeNotifications"
  | "webhooks"
  | "conversations"
  | "dataroomUpload"
  | "inDocumentLinks"
  | "usStorage"
  | "dataroomIndex"
  | "dataroomFreeze"
  | "slack"
  | "annotations"
  | "dataroomInvitations"
  | "workflows"
  | "ai"
  | "sso"
  | "textSelection"
  | "redaction"
  | "requestList"
  | "htmlDocuments"
  | "hideFooterOnAccessForm"
  | "customPrivacyUrl";

/**
 * Self-hosted feature set. Features shipped with Bindery are always on;
 * features that were removed from this fork stay off so leftover checks
 * evaluate safely.
 */
const SELF_HOSTED_FEATURES: Record<BetaFeatures, boolean> = {
  tokens: false,
  incomingWebhooks: false,
  roomChangeNotifications: true,
  webhooks: true,
  conversations: false,
  dataroomUpload: true,
  inDocumentLinks: true,
  usStorage: false,
  dataroomIndex: true,
  dataroomFreeze: false,
  slack: false,
  annotations: true,
  dataroomInvitations: false,
  workflows: false,
  ai: false,
  sso: false,
  textSelection: true,
  redaction: false,
  requestList: false,
  htmlDocuments: true,
  hideFooterOnAccessForm: true,
  customPrivacyUrl: false,
};

export const getFeatureFlags = async (_opts: { teamId?: string } = {}) => ({
  ...SELF_HOSTED_FEATURES,
});
