/**
 * Bindery background worker.
 *
 * Runs every background job (document conversion, video processing,
 * notifications, exports, bulk downloads) and the scheduled maintenance
 * tasks. Start with `npx tsx worker/index.ts`; it uses the same environment
 * as the web app.
 */
import { type Job, Worker } from "bullmq";

import { createJobsConnection } from "@/lib/jobs/connection";
import { processors } from "@/lib/jobs/processors";
import type { JobContext } from "@/lib/jobs/processors/context";
import {
  QUEUE_NAMES,
  QUEUE_PREFIX,
  type QueueName,
  getQueue,
} from "@/lib/jobs/queues";
import type { JobName } from "@/lib/jobs/types";

/** Parallel jobs per queue; override with e.g. WORKER_CONCURRENCY_VIDEO=2. */
const DEFAULT_CONCURRENCY: Record<QueueName, number> = {
  documents: 2, // mupdf rendering is CPU/memory heavy
  video: 1, // ffmpeg uses all cores
  notifications: 5,
  exports: 2,
  maintenance: 1,
};

function concurrencyFor(queue: QueueName): number {
  const value = Number(process.env[`WORKER_CONCURRENCY_${queue.toUpperCase()}`]);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_CONCURRENCY[queue];
}

/** Cron schedules (UTC) for recurring jobs. */
const SCHEDULES: {
  id: string;
  pattern: string;
  name: JobName;
  data: Record<string, unknown>;
}[] = [
  { id: "dataroom-digest-daily", pattern: "0 9 * * *", name: "dataroom-digest", data: { frequency: "daily" } },
  { id: "dataroom-digest-weekly", pattern: "0 9 * * 1", name: "dataroom-digest", data: { frequency: "weekly" } },
  { id: "cleanup-expired-exports", pattern: "0 2 * * *", name: "cleanup-expired-exports", data: {} },
  { id: "prune-analytics", pattern: "30 3 * * *", name: "prune-analytics", data: {} },
];

function contextFor(job: Job): JobContext {
  return {
    jobId: job.id ?? "unknown",
    attempt: job.attemptsMade + 1,
    setProgress: async (progress, text) => {
      await job.updateProgress({ progress, text });
    },
    updateData: async (data) => {
      await job.updateData(data);
    },
    log: (message, meta) => {
      const suffix = meta ? ` ${JSON.stringify(meta)}` : "";
      console.log(`[${job.queueName}/${job.name}#${job.id}] ${message}${suffix}`);
    },
  };
}

async function run(job: Job) {
  const processor = processors[job.name as JobName] as
    | ((data: unknown, ctx: JobContext) => Promise<unknown>)
    | undefined;
  if (!processor) {
    throw new Error(`No processor registered for job "${job.name}"`);
  }
  return processor(job.data, contextFor(job));
}

async function registerSchedules() {
  const queue = getQueue("maintenance");
  for (const schedule of SCHEDULES) {
    await queue.upsertJobScheduler(
      schedule.id,
      { pattern: schedule.pattern, tz: "UTC" },
      { name: schedule.name, data: schedule.data },
    );
  }
}

async function main() {
  const workers = QUEUE_NAMES.map((queueName) => {
    const worker = new Worker(queueName, run, {
      connection: createJobsConnection(),
      prefix: QUEUE_PREFIX,
      concurrency: concurrencyFor(queueName),
      // Long PDF/video jobs: renew the lock well before it expires.
      lockDuration: 5 * 60 * 1000,
    });
    worker.on("failed", (job, err) => {
      console.error(
        `[${queueName}/${job?.name}#${job?.id}] failed (attempt ${job?.attemptsMade}): ${err.message}`,
      );
    });
    worker.on("error", (err) => {
      console.error(`[${queueName}] worker error:`, err);
    });
    return worker;
  });

  await registerSchedules();
  console.log(
    `Bindery worker started: ${QUEUE_NAMES.map((q) => `${q}×${concurrencyFor(q)}`).join(", ")}`,
  );

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`${signal} received, finishing active jobs…`);
    await Promise.allSettled(workers.map((w) => w.close()));
    process.exit(0);
  };
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

main().catch((error) => {
  console.error("Worker failed to start", error);
  process.exit(1);
});
