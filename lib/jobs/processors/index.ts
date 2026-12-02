import type { JobName, JobPayloads } from "../types";
import { bulkDownload } from "./bulk-download";
import type { JobContext } from "./context";
import { convertPdf } from "./convert-pdf";
import { sendDataroomChangeNotification } from "./dataroom-change-notification";
import { exportVisits } from "./export-visits";
import {
  cleanupExpiredExports,
  runDataroomDigest,
  runPruneAnalytics,
} from "./maintenance";
import { processVideo } from "./process-video";
import { sendSlackNotification } from "./slack-notification";

type Processor<N extends JobName> = (
  data: JobPayloads[N],
  ctx: JobContext,
) => Promise<unknown>;

/** Every job name mapped to the function that runs it. */
export const processors: { [N in JobName]: Processor<N> } = {
  "convert-pdf": convertPdf,
  "process-video": processVideo,
  "dataroom-change-notification": sendDataroomChangeNotification,
  "slack-notification": sendSlackNotification,
  "export-visits": exportVisits,
  "bulk-download": bulkDownload,
  "dataroom-digest": runDataroomDigest,
  "cleanup-expired-exports": cleanupExpiredExports,
  "prune-analytics": runPruneAnalytics,
};
