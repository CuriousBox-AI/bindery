import type { JobsOptions } from "bullmq";

import { getJobsConnection } from "./connection";
import { JOB_QUEUE, type QueueName, getQueue } from "./queues";
import type { JobName, JobPayloads } from "./types";

export type EnqueueOptions = {
  /** Stable id; enqueueing the same id twice while it exists is a no-op. */
  jobId?: string;
  /** Delay in milliseconds before the job becomes runnable. */
  delay?: number;
  attempts?: number;
  /** Tags (e.g. `version:<id>`) to look jobs up by, see getJobsByTag. */
  tags?: string[];
};

const TAG_TTL_SECONDS = 24 * 3600;
const MAX_JOBS_PER_TAG = 20;

export const tagKey = (tag: string) => `bindery:job-tag:${tag}`;

/**
 * Public job reference: `<queue>.<id>`. Returned to clients and accepted
 * by the status API.
 */
export const toJobRef = (queue: QueueName, id: string) => `${queue}.${id}`;

export function parseJobRef(
  ref: string,
): { queue: QueueName; id: string } | null {
  const dot = ref.indexOf(".");
  if (dot <= 0) return null;
  const queue = ref.slice(0, dot) as QueueName;
  if (!Object.values(JOB_QUEUE).includes(queue)) return null;
  return { queue, id: ref.slice(dot + 1) };
}

/** BullMQ custom ids may not contain ":". */
export const safeJobId = (id: string) => id.replace(/:/g, "-");

export async function enqueue<N extends JobName>(
  name: N,
  data: JobPayloads[N],
  opts: EnqueueOptions = {},
): Promise<{ id: string; ref: string }> {
  const queueName = JOB_QUEUE[name];
  const jobOpts: JobsOptions = {};
  if (opts.jobId) jobOpts.jobId = safeJobId(opts.jobId);
  if (opts.delay) jobOpts.delay = opts.delay;
  if (opts.attempts) jobOpts.attempts = opts.attempts;

  const job = await getQueue(queueName).add(name, data, jobOpts);
  const id = job.id as string;
  const ref = toJobRef(queueName, id);

  if (opts.tags?.length) {
    const pipeline = getJobsConnection().pipeline();
    for (const tag of opts.tags) {
      pipeline.lrem(tagKey(tag), 0, ref);
      pipeline.lpush(tagKey(tag), ref);
      pipeline.ltrim(tagKey(tag), 0, MAX_JOBS_PER_TAG - 1);
      pipeline.expire(tagKey(tag), TAG_TTL_SECONDS);
    }
    await pipeline.exec();
  }

  return { id, ref };
}

/** Remove a queued or delayed job (best effort; running jobs finish). */
export async function cancelJob(ref: string): Promise<boolean> {
  const parsed = parseJobRef(ref);
  if (!parsed) return false;
  const job = await getQueue(parsed.queue).getJob(parsed.id);
  if (!job) return false;
  const state = await job.getState();
  if (state === "active" || state === "completed" || state === "failed") {
    return false;
  }
  await job.remove();
  return true;
}
