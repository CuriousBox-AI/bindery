import { Queue } from "bullmq";

import { getJobsConnection } from "./connection";
import type { JobName } from "./types";

/**
 * Jobs are grouped into queues so each kind of work gets its own worker
 * concurrency (see worker/index.ts).
 */
export const QUEUE_NAMES = [
  "documents",
  "video",
  "notifications",
  "exports",
  "maintenance",
] as const;

export type QueueName = (typeof QUEUE_NAMES)[number];

export const JOB_QUEUE: Record<JobName, QueueName> = {
  "convert-pdf": "documents",
  "process-video": "video",
  "dataroom-change-notification": "notifications",
  "slack-notification": "notifications",
  "export-visits": "exports",
  "bulk-download": "exports",
  "dataroom-digest": "maintenance",
  "cleanup-expired-exports": "maintenance",
  "prune-analytics": "maintenance",
};

/** Queue prefix in Redis, so Bindery keys are easy to spot. */
export const QUEUE_PREFIX = "bindery";

const queues = new Map<QueueName, Queue>();

export function getQueue(name: QueueName): Queue {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: getJobsConnection(),
      prefix: QUEUE_PREFIX,
      defaultJobOptions: {
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        // Keep finished jobs around long enough for the UI to read them.
        removeOnComplete: { age: 24 * 3600, count: 5_000 },
        removeOnFail: { age: 7 * 24 * 3600, count: 5_000 },
      },
    });
    queues.set(name, queue);
  }
  return queue;
}
