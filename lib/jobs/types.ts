import type { VideoProcessingMode } from "@/lib/video/processing-plan";

import type { BulkDownloadPayload } from "./processors/bulk-download";
import type { ExportVisitsPayload } from "./processors/export-visits";
import type { SlackNotificationPayload } from "./processors/slack-notification";

/** Payload for every job, keyed by job name. */
export type JobPayloads = {
  "convert-pdf": {
    documentId: string;
    documentVersionId: string;
    teamId: string;
    versionNumber?: number;
  };
  "process-video": {
    documentVersionId: string;
    teamId: string;
    mode: VideoProcessingMode;
  };
  "dataroom-change-notification": {
    dataroomId: string;
    dataroomDocumentIds: string[];
    senderUserId: string | null;
    teamId: string;
    excludeViewerId?: string;
  };
  "slack-notification": SlackNotificationPayload;
  "export-visits": ExportVisitsPayload;
  "bulk-download": BulkDownloadPayload;
  "dataroom-digest": { frequency: "daily" | "weekly" };
  "cleanup-expired-exports": Record<string, never>;
  "prune-analytics": Record<string, never>;
};

export type JobName = keyof JobPayloads;

/** Progress reported by long-running jobs and shown in the UI. */
export type JobProgress = { progress: number; text: string };

/** Normalised job state exposed to the UI. */
export type JobState = "QUEUED" | "EXECUTING" | "COMPLETED" | "FAILED";
